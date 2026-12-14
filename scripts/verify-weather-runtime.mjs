import { mock } from 'node:test';
import assert from 'node:assert/strict';
import { fetchDesktopWidgetWeather } from '../src/shell/desktop-shell/runtime/widgets/weather-runtime.js';

const originalFetch = globalThis.fetch;

function jsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return data;
    }
  };
}

function geocodingPayload(name) {
  return {
    results: [{ name, country: '中国', latitude: 39.9, longitude: 116.4 }]
  };
}

function forecastPayload() {
  return {
    current: {
      temperature_2m: 22,
      relative_humidity_2m: 48,
      apparent_temperature: 21,
      weather_code: 0,
      wind_speed_10m: 8
    },
    daily: {
      time: ['2026-07-19'],
      weather_code: [0],
      temperature_2m_max: [27],
      temperature_2m_min: [18]
    }
  };
}

try {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    await Promise.resolve();
    return String(url).includes('geocoding-api')
      ? jsonResponse(geocodingPayload('北京'))
      : jsonResponse(forecastPayload());
  };

  const [first, second] = await Promise.all([
    fetchDesktopWidgetWeather('北京'),
    fetchDesktopWidgetWeather(' 北京 ')
  ]);

  assert.deepEqual(first, second, '归一化后的同城市并发请求应得到同一份数据');
  assert.equal(calls.filter((url) => url.includes('geocoding-api')).length, 1, '同城市并发只请求一次地理编码');
  assert.equal(calls.filter((url) => url.includes('/v1/forecast')).length, 1, '同城市并发只请求一次天气预报');
  assert.equal(calls[0].includes('name=%E5%8C%97%E4%BA%AC'), true, '请求城市应先 trim');

  let failureCalls = 0;
  globalThis.fetch = async (url) => {
    failureCalls += 1;
    if (failureCalls === 1) return jsonResponse({}, 500);
    return String(url).includes('geocoding-api')
      ? jsonResponse(geocodingPayload('上海'))
      : jsonResponse(forecastPayload());
  };

  await assert.rejects(
    fetchDesktopWidgetWeather('上海'),
    /Weather geocoding failed: 500/,
    '首次失败应向调用方暴露错误'
  );
  const retryResult = await fetchDesktopWidgetWeather('上海');
  assert.equal(retryResult.city, '上海', '失败 settle 后必须允许同城市重试');
  assert.equal(failureCalls, 3, '重试应重新执行地理编码和天气预报');

  const cityCalls = [];
  globalThis.fetch = async (url) => {
    cityCalls.push(String(url));
    if (String(url).includes('geocoding-api')) {
      const city = String(url).includes('%E5%B9%BF%E5%B7%9E') ? '广州' : '深圳';
      return jsonResponse(geocodingPayload(city));
    }
    return jsonResponse(forecastPayload());
  };

  const [guangzhou, shenzhen] = await Promise.all([
    fetchDesktopWidgetWeather('广州'),
    fetchDesktopWidgetWeather('深圳')
  ]);
  assert.equal(guangzhou.city, '广州');
  assert.equal(shenzhen.city, '深圳');
  assert.equal(cityCalls.filter((url) => url.includes('geocoding-api')).length, 2, '不同城市不能被错误合并');
  assert.equal(cityCalls.filter((url) => url.includes('/v1/forecast')).length, 2, '不同城市各自请求天气');

  for (const [apparent, expected] of [[0, 0], [-3, -3], [null, 5], [undefined, 5]]) {
    globalThis.fetch = async (url) => {
      if (String(url).includes('geocoding-api')) return jsonResponse(geocodingPayload('零度城市'));
      const payload = forecastPayload();
      payload.current.temperature_2m = 5;
      payload.current.apparent_temperature = apparent;
      return jsonResponse(payload);
    };
    const weather = await fetchDesktopWidgetWeather('零度城市');
    assert.equal(weather.apparent, expected, '合法零值/负值必须保留，仅缺失体感值才回退到实温');
  }

  globalThis.fetch = (_url, options = {}) => new Promise((_resolve, reject) => {
    options.signal?.addEventListener('abort', () => {
      reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    }, { once: true });
  });
  await assert.rejects(
    fetchDesktopWidgetWeather('超时城市', { timeoutMs: 20 }),
    /Weather request timed out after 20ms/,
    '无响应的天气请求必须在预算内中止'
  );

  globalThis.fetch = async () => {
    throw new Error('空城市不应触发 fetch');
  };
  assert.equal(await fetchDesktopWidgetWeather('   '), null, '纯空白城市应直接返回 null');

  const tick = () => new Promise((resolve) => setImmediate(resolve));
  mock.timers.enable({ apis: ['setTimeout'] });
  for (const stage of ['geo-fetch', 'geo-json', 'forecast-fetch', 'forecast-json']) {
    const late = Promise.withResolvers();
    const retry = Promise.withResolvers();
    const signals = [];
    const geo = geocodingPayload('旧城市');
    const location = Promise.withResolvers();
    const forecast = forecastPayload();
    globalThis.fetch = (url, { signal }) => {
      signals.push(signal);
      if (url.includes('geocoding-api')) {
        if (stage === 'geo-fetch') return late.promise;
        if (stage === 'geo-json') return jsonResponse(late.promise);
        return jsonResponse(location.promise);
      }
      return stage === 'forecast-fetch' ? late.promise : jsonResponse(late.promise);
    };
    const results = Promise.allSettled([
      fetchDesktopWidgetWeather('City'), fetchDesktopWidgetWeather(' city ')
    ]);
    // Spend most of the original budget before the forecast can start.
    await tick();
    assert.equal(signals.length, 1);
    mock.timers.tick(7000);
    location.resolve(geo);
    await tick();
    const hops = stage.startsWith('geo') ? 1 : 2;
    assert.equal(signals.length, hops);
    assert.ok(signals.every((signal) => signal === signals[0]));
    assert.equal(signals[0].aborted, false);
    mock.timers.tick(1000);
    const settled = await Promise.race([results, tick()]);
    assert.ok(settled, stage + ' 卡住时两个调用方都应在原截止时间结算');
    for (const result of settled) {
      assert.equal(result.status, 'rejected');
      assert.match(result.reason.message, /Weather request timed out after 8000ms/);
    }
    assert.equal(signals[0].aborted, true);
    assert.equal(signals.length, hops, '超时不能自动重试');

    const urls = [];
    globalThis.fetch = (url) => {
      urls.push(url);
      return url.includes('geocoding-api') ? retry.promise : jsonResponse(forecast);
    };
    const fresh = fetchDesktopWidgetWeather('city');
    await tick();
    const payload = hops === 1 ? geo : forecast;
    late.resolve(stage.endsWith('fetch') ? jsonResponse(payload) : payload);
    await tick();
    const shared = fetchDesktopWidgetWeather('CITY');
    await tick();
    assert.equal(urls.length, 1, '迟到结果不能启动预报或清除新请求');
    retry.resolve(jsonResponse(geocodingPayload('新城市')));
    for (const result of await Promise.all([fresh, shared])) assert.equal(result.city, '新城市');
    assert.equal(urls.length, 2);
  }

  console.log('weather runtime contract passed');
} finally {
  mock.timers.reset();
  globalThis.fetch = originalFetch;
}
