import playwright from 'playwright';

const wsEndpoint = process.env.SKY_PW_WS_ENDPOINT;
if (wsEndpoint && playwright?.chromium) {
  const originalLaunch = playwright.chromium.launch.bind(playwright.chromium);
  playwright.chromium.launch = async function sharedLaunch(options = {}) {
    const customFlags = Boolean(
      options?.executablePath ||
      options?.channel ||
      options?.proxy ||
      options?.headless === false ||
      (Array.isArray(options?.args) && options.args.length > 0)
    );
    if (customFlags) {
      return originalLaunch(options);
    }
    try {
      return await playwright.chromium.connect(wsEndpoint);
    } catch {
      return originalLaunch(options);
    }
  };
}
