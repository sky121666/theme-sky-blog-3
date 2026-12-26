import type { ConfigGroupDefinition, FormKitNode, PluginTabId } from '../types.ts';
import { ALL_PLUGIN_TABS, DEFAULT_ENABLED_PLUGIN_TABS, PLUGINS_FIELDS, STANDARD_IMAGE_ACCEPTS } from '../fields.ts';
import { buildGroupHeaderNodes, settingDetails, wrapSegmentSection } from '../formkit-helpers.ts';
export { ALL_PLUGIN_TABS, DEFAULT_ENABLED_PLUGIN_TABS, PLUGINS_FIELDS };
const PLUGIN_SUBTAB_ID = 'sky_plugin_section';
const SEGMENTS = ALL_PLUGIN_TABS.map(({ label, id }) => ({ label, value: id }));
const SHOP_PRESET_ICON_OPTIONS = Object.freeze([{ label: '文件夹', value: 'folder', icon: 'lucide:folder' },
{ label: '灵感', value: 'sparkles', icon: 'lucide:sparkles' }, { label: '代码', value: 'code', icon: 'lucide:code' }, { label: '设计', value: 'palette', icon: 'lucide:palette' }, { label: '阅读', value: 'book-open', icon: 'lucide:book-open' },
{ label: '音乐', value: 'music', icon: 'lucide:music' }, { label: '游戏', value: 'gamepad-2', icon: 'lucide:gamepad-2' }, { label: '摄影', value: 'camera', icon: 'lucide:camera' }, { label: '商品', value: 'package', icon: 'lucide:package' },
{ label: '工具', value: 'wrench', icon: 'lucide:wrench' }]);
function wrapPluginPanel(pluginId: PluginTabId, label: string, children: FormKitNode[]): FormKitNode {
  return wrapSegmentSection({
    segmentsId: PLUGIN_SUBTAB_ID, segmentValue: pluginId, sectionLabel: `应用 · ${label}`,
    fallbackFocus: '#sky_enabled_plugin_tabs', children
  });
}
export const pluginsGroup: ConfigGroupDefinition = {
  key: 'plugins', label: '应用', segmentsId: PLUGIN_SUBTAB_ID, segments: SEGMENTS, fields: PLUGINS_FIELDS,
  buildFormSchema() {
    return [{
      $el: 'div', attrs: { 'data-sky-plugin-switcher': '' },
      children: buildGroupHeaderNodes({
        segmentsId: PLUGIN_SUBTAB_ID, label: '应用', defaultValue: 'moments', segments: SEGMENTS
      })
    }, {
      $cmp: 'SkyBlogPluginStatus', props: { selected: `$get(${PLUGIN_SUBTAB_ID}).value` }
    }, wrapPluginPanel('moments', '瞬间', [{
      $formkit: 'group', id: 'plugins_moments_group', name: 'moments', 'outer-class': 'sky-flat-group', value: {
        cover: { image_url: '' }, profile: { display_name: '', subtitle: '' }, style: { color_mode: 'wechat' }, publish: { enabled: true, image_upload: true, video_upload: true, audio_upload: true }
      }, children: [{
        $formkit: 'group',
        name: 'cover', 'outer-class': 'sky-flat-group', value: { image_url: '' }, children: [{
          $formkit: 'attachment', id: 'plugins_moments_cover_image', name: 'image_url', label: '封面图片', width: '12rem', aspectRatio: '16/9', value: '',
          accepts: [...STANDARD_IMAGE_ACCEPTS]
        }]
      }, {
        $formkit: 'group', name: 'profile', 'outer-class': 'sky-flat-group', value: { display_name: '', subtitle: '' }, children: [
          { $formkit: 'text', id: 'plugins_moments_display_name', name: 'display_name', label: '封面名称', value: '' }, { $formkit: 'text', id: 'plugins_moments_subtitle', name: 'subtitle', label: '封面副标题', value: '' }
        ]
      }, {
        $formkit: 'group', name: 'style', 'outer-class': 'sky-flat-group', value: { color_mode: 'wechat' }, children: [{
          $formkit: 'toggle', id: 'plugins_moments_color_mode', name: 'color_mode', label: '配色模式', value: 'wechat', options: [
            { label: '微信风格', value: 'wechat' }, { label: '跟随主题', value: 'theme' }
          ]
        }]
      }, {
        $formkit: 'group', name: 'publish', 'outer-class': 'sky-flat-group', value: { enabled: true, image_upload: true, video_upload: true, audio_upload: true },
        children: [{ $formkit: 'switch', id: 'plugins_moments_publish_enabled', name: 'enabled', label: '前端发布', value: true },
        { $formkit: 'switch', name: 'image_upload', label: '图片上传', if: '$get(plugins_moments_publish_enabled).value', value: true },
        { $formkit: 'switch', name: 'video_upload', label: '视频上传', if: '$get(plugins_moments_publish_enabled).value', value: true },
        { $formkit: 'switch', name: 'audio_upload', label: '音频上传', if: '$get(plugins_moments_publish_enabled).value', value: true }]
      }]
    }]), wrapPluginPanel('photos', '图库', [{
      $formkit: 'group', id: 'plugins_photos_group',
      name: 'photos', 'outer-class': 'sky-flat-group', value: { enable_coverflow: true, default_layout: 'masonry' }, children: [{
        $formkit: 'switch', id: 'plugins_photos_enable_coverflow', name: 'enable_coverflow',
        label: 'CoverFlow 展廊', value: true
      }, {
        $formkit: 'select', id: 'plugins_photos_default_layout', 'outer-class': 'sky-host-plugins_photos_default_layout', name: 'default_layout', label: '默认布局', value: 'masonry', options: [
          { label: '瀑布流', value: 'masonry', icon: 'lucide:layout-dashboard' }, { label: '规整网格', value: 'grid', icon: 'lucide:grid-3x3' }
        ]
      }]
    }]),
    wrapPluginPanel('links', '友链', [{
      $formkit: 'group', id: 'plugins_links_group', name: 'links', 'outer-class': 'sky-flat-group', value: { profile: { display_name: '' } }, children: [{
        $formkit: 'group', name: 'profile', 'outer-class': 'sky-flat-group',
        value: { display_name: '' }, children: [{ $formkit: 'text', id: 'plugins_links_display_name', name: 'display_name', label: '全部友链标题', value: '' }]
      }]
    }]), wrapPluginPanel('docsme', '文档', [{
      $formkit: 'group',
      id: 'plugins_docsme_group', name: 'docsme', 'outer-class': 'sky-flat-group', value: { enable_3d_bookshelf: true }, children: [{
        $formkit: 'switch', id: 'plugins_docsme_enable_3d_bookshelf', name: 'enable_3d_bookshelf',
        label: '3D 书籍卡片', value: true
      }]
    }]), wrapPluginPanel('douban', '豆瓣', [{
      $formkit: 'group', id: 'plugins_douban_group', name: 'douban', 'outer-class': 'sky-flat-group', value: {
        profile: { icon: '', display_name: '', subtitle: '' }, style: { color_mode: 'douban' }, enable_3d_books: true
      }, children: [{
        $formkit: 'group', name: 'profile', 'outer-class': 'sky-flat-group',
        value: { icon: '', display_name: '', subtitle: '' }, children: [{ $formkit: 'iconify', id: 'plugins_douban_icon', name: 'icon', label: '图标', format: 'svg', value: '' },
        { $formkit: 'text', id: 'plugins_douban_display_name', name: 'display_name', label: '标题', value: '' }, { $formkit: 'textarea', id: 'plugins_douban_subtitle', name: 'subtitle', label: '说明', value: '' }]
      }, {
        $formkit: 'group', name: 'style', 'outer-class': 'sky-flat-group', value: { color_mode: 'douban' }, children: [{
          $formkit: 'toggle', id: 'plugins_douban_color_mode', name: 'color_mode', label: '配色模式', value: 'douban', options: [
            { label: '豆瓣绿', value: 'douban' }, { label: '跟随主题', value: 'theme' }
          ]
        }]
      }, { $formkit: 'switch', id: 'plugins_douban_enable_3d_books', name: 'enable_3d_books', label: '3D 书脊翻页', value: true }]
    }]),
    wrapPluginPanel('bangumis', '追番', [{
      $formkit: 'group', id: 'plugins_bangumis_group', name: 'bangumis', 'outer-class': 'sky-flat-group', value: { default_tab: 'watching' }, children: [{
        $formkit: 'select',
        id: 'plugins_bangumis_default_tab', name: 'default_tab', label: '默认状态', value: 'watching', options: [{ label: '在看', value: 'watching', icon: 'lucide:play-circle' }, { label: '想看', value: 'wish', icon: 'lucide:bookmark' },
        { label: '已看', value: 'done', icon: 'lucide:check-circle-2' }]
      }]
    }]), wrapPluginPanel('steam', 'Steam', [{
      $formkit: 'group', id: 'plugins_steam_group', name: 'steam', 'outer-class': 'sky-flat-group',
      value: { cover: { image_url: '' } }, children: [{
        $formkit: 'group', name: 'cover', 'outer-class': 'sky-flat-group', value: { image_url: '' }, children: [{
          $formkit: 'attachment', id: 'plugins_steam_cover_image', name: 'image_url', label: '背景图片',
          width: '12rem', aspectRatio: '16/9', value: '', accepts: [...STANDARD_IMAGE_ACCEPTS]
        }]
      }]
    }]), wrapPluginPanel('equipments', '装备', [{
      $formkit: 'group', id: 'plugins_equipments_group', name: 'equipments',
      'outer-class': 'sky-flat-group', value: { profile: { display_name: '', subtitle: '' }, default_card_finish: 'holo-iridescent' }, children: [{
        $formkit: 'group', name: 'profile', 'outer-class': 'sky-flat-group',
        value: { display_name: '', subtitle: '' }, children: [{ $formkit: 'text', id: 'plugins_equipments_display_name', name: 'display_name', label: '页面标题', value: '' },
        { $formkit: 'textarea', id: 'plugins_equipments_subtitle', name: 'subtitle', label: '页面简介', value: '' }]
      }, {
        $formkit: 'select', id: 'plugins_equipments_default_card_finish', name: 'default_card_finish',
        label: '3D 卡面材质', help: '装备注解可覆盖', value: 'holo-iridescent', options: [{ label: '虹彩全息', value: 'holo-iridescent', icon: 'lucide:sparkles' },
        { label: '棱镜折射', value: 'holo', icon: 'lucide:diamond' }, { label: '柔光虹彩', value: 'iridescent', icon: 'lucide:rainbow' },
        { label: '珠光陶瓷', value: 'pearl', icon: 'lucide:circle-dot' }, { label: '星闪微粒', value: 'sparkle', icon: 'lucide:wand-sparkles' },
        { label: '阳极镜铬', value: 'chrome', icon: 'lucide:shield' }, { label: '精密蚀刻', value: 'etched', icon: 'lucide:layers' }]
      }]
    }]), wrapPluginPanel('shop', '商城', [{
      $formkit: 'group', id: 'plugins_shop_group', name: 'shop', 'outer-class': 'sky-flat-group', value: {
        display: { show_description: true, dock_entry_enabled: false }, navigation: { sidebar_categories: [], category_appearances: [] },
        home: { hero_product: '', hero_image: '', hero_title: '', hero_description: '', featured_products: [], compact_products: [], preview_products: [] }, enable_coverflow: true
      }, children: [{
        $formkit: 'group', name: 'display',
        'outer-class': 'sky-flat-group', value: { show_description: true, dock_entry_enabled: false }, children: [{ $formkit: 'switch', id: 'plugins_shop_show_description', name: 'show_description', label: '商品简介', value: true },
        { $formkit: 'switch', id: 'plugins_shop_dock_entry_enabled', name: 'dock_entry_enabled', label: 'Dock 入口', value: false }]
      }, {
        $formkit: 'switch', id: 'plugins_shop_enable_coverflow', name: 'enable_coverflow',
        label: 'CoverFlow 展廊', help: '需两件有效推荐商品', value: true
      }, {
        $formkit: 'group', name: 'navigation', 'outer-class': 'sky-flat-group', value: { sidebar_categories: [], category_appearances: [] }, children: [{
          $formkit: 'ecommerceProductCategorySelect', id: 'plugins_shop_sidebar_categories', name: 'sidebar_categories', label: '侧栏分类', multiple: true, sortable: true, clearable: true, searchable: true, allowCreate: false,
          value: []
        }, {
          $el: 'div', attrs: { 'data-sky-settings-array': 'plugins_shop_category_appearances' }, children: [{
            $formkit: 'array', id: 'plugins_shop_category_appearances', name: 'category_appearances',
            label: '分类外观', addLabel: '添加分类外观', value: [], itemLabels: [{ type: 'text', label: '$value.category_id' }], children: [{
              $formkit: 'ecommerceProductCategorySelect', id: 'plugins_shop_cat_appearance_id',
              name: 'category_id', label: '商品分类', multiple: false, searchable: true, clearable: true, allowCreate: false, validation: 'required', value: ''
            }, {
              $formkit: 'select', id: 'plugins_shop_cat_appearance_icon_mode',
              name: 'icon_mode', label: '图标模式', value: 'preset', options: [{ label: '内置图标', value: 'preset', icon: 'lucide:folder' }, { label: 'Iconify 图标', value: 'iconify', icon: 'lucide:sparkles' },
              { label: '自定义图片', value: 'image', icon: 'lucide:image' }]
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
              id: 'plugins_shop_cat_appearance_color', name: 'color', label: '点缀色', value: ''
            }]
          }]
        }]
      }, {
        $formkit: 'group', name: 'home', label: '首页推荐', value: {
          hero_product: '', hero_image: '', hero_title: '',
          hero_description: '', featured_products: [], compact_products: [], preview_products: []
        }, children: [{
          $formkit: 'ecommerceProductSelect', id: 'plugins_shop_hero_product', name: 'hero_product', label: '主推商品',
          multiple: false, clearable: true, searchable: true, allowCreate: false, value: ''
        }, {
          $formkit: 'attachment', id: 'plugins_shop_hero_image', name: 'hero_image', label: '宣传图', width: '12rem', aspectRatio: '16/9',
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
    }]), wrapPluginPanel('music', '音乐', [{
      $formkit: 'group', id: 'plugins_music_group', name: 'music', 'outer-class': 'sky-flat-group',
      value: { enabled: true, player_mode: 'both' },
      children: [{
        $formkit: 'switch', id: 'plugins_music_enabled', name: 'enabled', label: '音乐播放器集成', value: true
      }, {
        $formkit: 'select', id: 'plugins_music_player_mode', name: 'player_mode', label: '播放器形态',
        if: '$get(plugins_music_enabled).value', value: 'both',
        options: [
          { label: '仅顶栏', value: 'menubar', icon: 'lucide:panel-top' },
          { label: '仅悬浮黑胶', value: 'floating', icon: 'lucide:disc-3' },
          { label: '同时显示', value: 'both', icon: 'lucide:layout-panel-top' }
        ]
      }]
    }]), wrapPluginPanel('schedule', '日程', [{
      $formkit: 'group', id: 'plugins_schedule_group', name: 'schedule', 'outer-class': 'sky-flat-group',
      value: { widget_integration: true, view_style: 'cockpit' },
      children: [{
        $formkit: 'switch', id: 'plugins_schedule_widget_integration', name: 'widget_integration',
        label: '日历小组件联动', help: '在桌面日历小组件显示忙碌状态与日程圆点', value: true
      }, {
        $formkit: 'toggle', id: 'plugins_schedule_view_style', name: 'view_style',
        label: '周历视图风格', help: '时间轴按 24 小时横向展示日程与占用率，周历网格按周一至周日分列展示', value: 'cockpit',
        options: [
          { label: '时间轴风格', value: 'cockpit' },
          { label: '周历网格风格', value: 'calendar' }
        ]
      }]
    }]), settingDetails('显示管理', [
      { $el: 'p', attrs: { class: 'sky-settings-note' }, children: '仅控制后台显示，不影响前台设置。' },
      {
        $formkit: 'checkbox', id: 'sky_enabled_plugin_tabs', name: 'enabled_plugin_tabs',
        'outer-class': 'sky-plugin-visibility', value: [...DEFAULT_ENABLED_PLUGIN_TABS], options: [...SEGMENTS]
      }
    ])];
  }
};
