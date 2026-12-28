import { writable } from "svelte/store";
import en from "./locales/en.json";
import es from "./locales/es.json";
import zhCN from "./locales/zh-cn.json";
import zhTW from "./locales/zh-tw.json";

const RESOURCES = { en, es, "zh-CN": zhCN, "zh-TW": zhTW };

function supportedLocale(tag) {
  if (!tag) return;
  try {
    const locale = new Intl.Locale(tag);
    if (locale.language === "en" || locale.language === "es") return locale.language;
    if (locale.language === "zh") return locale.maximize().script === "Hant" ? "zh-TW" : "zh-CN";
  } catch { /* An invalid preference should not hide a supported browser language. */ }
}

export function getLocale() {
  const cookie = document.cookie.match(/(?:^|;\s*)language=([^;]+)/)?.[1];
  return supportedLocale(cookie) || [navigator.language, ...(navigator.languages || [])].map(supportedLocale).find(Boolean) || "en";
}

function lookup(dict, key) {
  let cur = dict;
  for (const part of String(key || "").split(".")) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = cur[part];
  }
  return typeof cur === "string" ? cur : undefined;
}

function interpolate(template, params) {
  if (!params) return template;
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (
    params[k] !== undefined && params[k] !== null ? String(params[k]) : ""
  ));
}

function createTranslator(lng) {
  const language = RESOURCES[lng] ? lng : "en";
  const dict = RESOURCES[language];
  const fallback = RESOURCES.en;
  const t = (key, params) => {
    const raw = lookup(dict, key)
      ?? lookup(fallback, key)
      ?? (params?.defaultValue !== undefined ? String(params.defaultValue) : String(key));
    return interpolate(raw, params);
  };
  return {
    language,
    t,
    changeLanguage(nextLng) {
      const resolved = supportedLocale(nextLng) || (RESOURCES[nextLng] ? nextLng : "en");
      store.set(createTranslator(resolved));
    },
  };
}

const store = writable(createTranslator(getLocale()));

export function changeLanguage(nextLng) {
  const resolved = supportedLocale(nextLng) || (RESOURCES[nextLng] ? nextLng : "en");
  store.set(createTranslator(resolved));
}

const i18n = { subscribe: store.subscribe, changeLanguage };
export default i18n;
