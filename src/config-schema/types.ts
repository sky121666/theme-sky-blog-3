import { type WallpaperPresetId } from './wallpaper-presets.ts';
export type TopLevelGroupKey = 'general' | 'visual' | 'desktop' | 'widgets' | 'pages' | 'plugins';
export type PluginTabId = 'moments' | 'photos' | 'links' | 'docsme' | 'douban' | 'bangumis' | 'steam' | 'equipments' | 'shop' | 'music' | 'schedule';
export interface ActiveWidgetSources {
  has_author_card: boolean;
  has_latest_posts: boolean;
  has_popular_posts: boolean;
  has_site_stats: boolean;
  has_weather: boolean;
  has_moments: boolean;
  has_photos: boolean;
  has_douban: boolean;
  has_bangumis: boolean;
  has_steam: boolean;
  has_docsme: boolean;
  has_shop: boolean;
  has_links: boolean;
  has_categories: boolean;
  has_tags: boolean;
}
export interface IconifyValue {
  value: string;
  name?: string;
  width?: string;
  color?: string;
  [key: string]: unknown;
}
export type OptionalIconValue = '' | IconifyValue;
export interface CustomDesktopIconItem {
  name: string;
  href: string;
  type?: 'folder' | 'document' | 'link';
  icon_mode?: 'preset' | 'iconify' | 'image';
  iconify?: OptionalIconValue;
  image_url?: string;
  bg_color?: string;
  external?: boolean;
  [key: string]: unknown;
}
export interface ShopCategoryAppearanceItem {
  category_id: string;
  icon_mode?: 'preset' | 'iconify' | 'image';
  icon?: string;
  iconify?: OptionalIconValue;
  image_url?: string;
  color?: string;
  [key: string]: unknown;
}
export interface ResolvedThemeConfig {
  general: {
    logo: {
      icon: OptionalIconValue;
      title: string;
    };
    navigation: {
      header_menu_name: string;
      dock_menu_name: string;
    };
    startup: {
      mode: 'direct' | 'boot';
      frequency: 'tab_once' | 'every_reload';
      logo_mode: 'apple' | 'site' | 'custom';
      logo_url: string;
    };
    developer: {
      debug_mode: boolean;
    };
  };
  visual: {
    color_scheme: 'system' | 'light' | 'dark';
    enable_frontend_setting: boolean;
    glass_clarity: number;
    glass_tint_light: number;
    glass_tint_dark: number;
    glass_edge_refraction: boolean;
    palette: {
      mode: 'preset' | 'custom';
      preset: 'blue' | 'purple' | 'pink' | 'red' | 'orange' | 'yellow' | 'green' | 'graphite';
      accent_color: string;
      selection_color: string;
      folder_color1: string;
      folder_color2: string;
      folder_color3: string;
    };
    background: {
      mode: 'preset' | 'solid' | 'image';
      flow: boolean;
      preset: WallpaperPresetId;
      image_url: string;
      solid_color: string;
    };
    typography: {
      cjk_autospace: boolean;
      tabular_nums: boolean;
    };
  };
  desktop: {
    menubar: {
      search_enabled: boolean;
      auth_enabled: boolean;
      mobile_menu_enabled: boolean;
      login_label: string;
      time_enabled: boolean;
      time_desktop_preset: 'time-only' | 'time-seconds' | 'date-time' | 'weekday-date-time' | 'month-day-weekday-time';
      time_mobile_preset: 'time-only' | 'time-seconds' | 'date-time' | 'weekday-date-time' | 'month-day-weekday-time';
      time_hour_cycle: 12 | 24;
      icons: {
        mobile_menu: OptionalIconValue;
        search: OptionalIconValue;
        auth: OptionalIconValue;
        theme_light: OptionalIconValue;
        theme_dark: OptionalIconValue;
      };
      dropdown_light_bg: string;
      dropdown_dark_bg: string;
    };
    dock: {
      settings_enabled: boolean;
      show_labels: boolean;
      magnification: boolean;
      icon_size: number;
      icon_gap: number;
      dock_padding: number;
      magnification_scale: number;
      glass_blur: number;
      glass_opacity: number;
    };
    notification_center: {
      title: string;
      guest_title: string;
      default_open: boolean;
    };
    header_dropdown_light_bg: string;
    header_dropdown_dark_bg: string;
    dock_icon_size: number;
  };
  widgets: {
    behavior: {
      enabled: boolean;
      hide_on_mobile: boolean;
      edit_enabled: boolean;
      fallback_cover: string;
    };
    weather: {
      city_name: string;
      refresh_minutes: number;
    };
    icons: {
      arrange_direction: 'left' | 'right';
      custom_icons: CustomDesktopIconItem[];
      categories: unknown[];
      tags: unknown[];
      posts: unknown[];
      single_pages: unknown[];
    };
    layout_json: string;
    active_sources: ActiveWidgetSources;
  };
  pages: {
    reader: {
      show_toc: boolean;
      show_copyright: boolean;
      default_license: string;
      default_license_url: string;
      show_ai_disclosure: boolean;
    };
    archives: {
      default_view: 'split' | 'time-machine';
      enable_time_machine: boolean;
    };
    auth: {
      lockscreen_clock: boolean;
      lockscreen_glass_card: boolean;
    };
  };
  plugins: {
    enabled_plugin_tabs: PluginTabId[];
    moments: {
      cover: {
        image_url: string;
      };
      profile: {
        display_name: string;
        subtitle: string;
      };
      style: {
        color_mode: 'wechat' | 'theme';
      };
      publish: {
        enabled: boolean;
        image_upload: boolean;
        video_upload: boolean;
        audio_upload: boolean;
      };
    };
    photos: {
      enable_coverflow: boolean;
      default_layout: 'masonry' | 'grid';
    };
    links: {
      profile: {
        display_name: string;
      };
    };
    docsme: {
      enable_3d_bookshelf: boolean;
    };
    douban: {
      profile: {
        icon: OptionalIconValue;
        display_name: string;
        subtitle: string;
      };
      style: {
        color_mode: 'douban' | 'theme';
      };
      enable_3d_books: boolean;
    };
    bangumis: {
      default_tab: 'watching' | 'wish' | 'done';
    };
    steam: {
      cover: {
        image_url: string;
      };
    };
    equipments: {
      profile: {
        display_name: string;
        subtitle: string;
      };
      default_card_finish: 'holo-iridescent' | 'holo' | 'iridescent' | 'pearl' | 'sparkle' | 'chrome' | 'etched';
    };
    shop: {
      display: {
        show_description: boolean;
        dock_entry_enabled: boolean;
      };
      navigation: {
        sidebar_categories: unknown[];
        category_appearances: ShopCategoryAppearanceItem[];
      };
      home: {
        hero_product: string;
        hero_image: string;
        hero_title: string;
        hero_description: string;
        featured_products: unknown[];
        compact_products: unknown[];
        preview_products: unknown[];
      };
      hero: {
        product: string;
        image: string;
        title: string;
        description: string;
      };
      enable_coverflow: boolean;
    };
    music: {
      enabled: boolean;
      player_mode: 'both' | 'menubar' | 'floating';
    };
    schedule: {
      widget_integration: boolean;
      view_style: 'cockpit' | 'calendar';
    };
  };
}
export type FormKitNode = Record<string, unknown>;
export interface ConfigFieldDescriptor {
  v1Path: string;
  pane: string;
  label: string;
  type: 'boolean' | 'number' | 'select' | 'text' | 'textarea' | 'color' | 'css-color' | 'image' | 'icon' | 'menu' | 'custom-icons' | 'content-list' | 'category-appearances' | 'external-editor' | 'url';
  default: unknown;
  writable: boolean;
  min?: number;
  max?: number;
  step?: number;
  options?: ReadonlyArray<{
    value: string | number;
    label: string;
    description?: string;
    icon?: string;
  }>;
  accepts?: ReadonlyArray<string>;
  source?: string;
  app?: string;
  maxCount?: number;
  editor?: string;
  consoleOnly?: boolean;
}
export interface ConfigGroupDefinition {
  key: TopLevelGroupKey;
  label: string;
  segmentsId: string;
  segments: ReadonlyArray<{
    label: string;
    value: string;
  }>;
  fields: ReadonlyArray<ConfigFieldDescriptor>;
  buildFormSchema: () => FormKitNode[];
}
