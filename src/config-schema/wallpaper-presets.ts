const images = '/themes/theme-sky-blog-3/assets/images';
function preset<T extends string>(value: T, label: string) {
  return {
    value, label,
    render: `${images}/wallpaper-presets/${value}.webp`,
    image: `${images}/wallpapers/${value}.webp`
  };
}

export const WALLPAPER_PRESET_OPTIONS = Object.freeze([
  preset('tahoe-dawn', '晨雾丝绸'),
  preset('tahoe-blue', '液态湖光'),
  preset('alpine-lilac', '棱镜虹彩'),
  preset('golden-amber', '沙丘金影'),
  preset('sequoia-mist', '红杉云海'),
  preset('sonoma-sunset', '晚霞流光'),
  preset('deep-sea', '极光冰川'),
  preset('graphite-night', '黑曜星潮')
]);
export type WallpaperPresetId = typeof WALLPAPER_PRESET_OPTIONS[number]['value'];

export const WALLPAPER_PRESET_ALIASES = Object.freeze({
  'aurora-mint': 'deep-sea',
  'coral-haze': 'sonoma-sunset',
  'arctic-pearl': 'tahoe-dawn',
  'midnight-indigo': 'graphite-night'
} satisfies Record<string, WallpaperPresetId>);

export function getWallpaperPreset(raw: unknown) {
  const key = typeof raw === 'string' ? raw.trim() : '';
  const value = Object.hasOwn(WALLPAPER_PRESET_ALIASES, key)
    ? WALLPAPER_PRESET_ALIASES[key as keyof typeof WALLPAPER_PRESET_ALIASES] : key;
  return WALLPAPER_PRESET_OPTIONS.find(item => item.value === value) ?? WALLPAPER_PRESET_OPTIONS[0];
}

export function resolveWallpaperPresetId(raw: unknown): WallpaperPresetId {
  return getWallpaperPreset(raw).value;
}
