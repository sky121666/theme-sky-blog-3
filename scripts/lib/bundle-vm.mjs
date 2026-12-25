import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function createStubPlugin(stubs = {}, ignoreCss = true) {
  const entries = Object.entries(stubs);
  return {
    name: 'theme-test-stubs',
    setup(build) {
      if (ignoreCss) {
        build.onResolve({ filter: /\.css(?:\?.*)?$/ }, (args) => ({
          path: args.path,
          namespace: 'theme-test-empty-css'
        }));
        build.onLoad({ filter: /.*/, namespace: 'theme-test-empty-css' }, () => ({
          contents: '',
          loader: 'js'
        }));
      }

      build.onResolve({ filter: /^virtual:/ }, (args) => ({
        path: args.path,
        namespace: 'theme-test-virtual'
      }));
      build.onLoad({ filter: /.*/, namespace: 'theme-test-virtual' }, () => ({
        contents: 'export default "";',
        loader: 'js'
      }));

      if (!entries.length) return;

      build.onResolve({ filter: /.*/ }, (args) => {
        for (const [key, spec] of entries) {
          if (args.path === key || (key.endsWith('/') && args.path.startsWith(key))) {
            return {
              path: key,
              namespace: 'theme-test-stub',
              pluginData: spec
            };
          }
        }
        return null;
      });

      build.onLoad({ filter: /.*/, namespace: 'theme-test-stub' }, (args) => ({
        contents: typeof args.pluginData === 'function' ? args.pluginData(args.path) : String(args.pluginData),
        loader: 'js'
      }));
    }
  };
}

/**
 * 将真实 ESM 模块或虚拟入口打包为自包含 IIFE 字符串，
 * 用于注入 Playwright 浏览器或 Node VM 沙箱，替代脆弱的源码切片/正则剥离。
 *
 * @param {string | { contents: string, resolveDir?: string, sourcefile?: string }} entry
 * @param {{
 *   globalName?: string,
 *   stubs?: Record<string, string | ((id: string) => string)>,
 *   ignoreCss?: boolean,
 *   define?: Record<string, string>,
 *   external?: string[],
 *   platform?: 'browser' | 'neutral' | 'node',
 *   minify?: boolean
 * }} [options]
 * @returns {string}
 */
export async function bundleModuleToIife(entry, options = {}) {
  const {
    globalName = '__themeBundle',
    stubs = {},
    ignoreCss = true,
    define = {},
    external = [],
    platform = 'browser',
    minify = false
  } = options;

  const isVirtual = typeof entry === 'object' && entry !== null && typeof entry.contents === 'string';
  const buildOptions = {
    absWorkingDir: REPO_ROOT,
    bundle: true,
    write: false,
    format: 'iife',
    globalName,
    platform,
    minify,
    treeShaking: true,
    external,
    define: {
      __THEME_BUILD_VERSION__: JSON.stringify('test'),
      __THEME_BUILD_REVISION__: JSON.stringify('test'),
      ...define
    },
    plugins: [createStubPlugin(stubs, ignoreCss)],
    logLevel: 'silent'
  };

  if (isVirtual) {
    buildOptions.stdin = {
      contents: entry.contents,
      resolveDir: entry.resolveDir || REPO_ROOT,
      sourcefile: entry.sourcefile || 'virtual-test-entry.js',
      loader: 'js'
    };
  } else {
    buildOptions.entryPoints = [entry];
  }

  const { outputFiles } = await build(buildOptions);
  return outputFiles[0].text;
}

/**
 * 在隔离 VM 上下文中执行打包后的真实模块，并返回导出命名空间对象。
 *
 * @param {string | { contents: string, resolveDir?: string, sourcefile?: string }} entry
 * @param {Record<string, any>} [globals]
 * @param {Parameters<typeof bundleModuleToIife>[1]} [options]
 */
export async function runBundledInVm(entry, globals = {}, options = {}) {
  const globalName = options.globalName || '__themeBundle';
  const code = await bundleModuleToIife(entry, { ...options, globalName });
  const context = vm.isContext(globals) ? globals : vm.createContext({ ...globals });
  vm.runInContext(code, context, {
    filename: typeof entry === 'string' ? entry : (entry.sourcefile || 'virtual-test-entry.js')
  });
  return context[globalName];
}
