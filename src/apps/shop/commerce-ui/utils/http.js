export class HttpError extends Error {
  constructor(response) {
    super(`Request failed with status code ${response.status}`);
    this.name = 'HTTPError';
    this.response = response;
  }
}

function resolveUrl(url, searchParams) {
  if (!searchParams) return url;
  const params = searchParams instanceof URLSearchParams
    ? searchParams
    : new URLSearchParams(Object.entries(searchParams).filter(([, v]) => v !== undefined && v !== null));
  const query = params.toString();
  if (!query) return url;
  return `${url}${url.includes('?') ? '&' : '?'}${query}`;
}

function request(method, url, options = {}) {
  const { signal, headers: rawHeaders, json, body: rawBody, searchParams, credentials = 'same-origin' } = options;
  const headers = new Headers(rawHeaders || undefined);
  let body = rawBody;
  if (json !== undefined) {
    if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    body = JSON.stringify(json);
  }

  const targetUrl = resolveUrl(url, searchParams);
  const promise = fetch(targetUrl, {
    method,
    signal,
    headers,
    body,
    credentials,
  }).then((response) => {
    if (!response.ok) throw new HttpError(response);
    return response;
  });

  promise.json = () => promise.then((res) => (res.status === 204 ? undefined : res.json()));
  promise.text = () => promise.then((res) => res.text());
  return promise;
}

export const http = {
  get: (url, options) => request('GET', url, options),
  post: (url, options) => request('POST', url, options),
  put: (url, options) => request('PUT', url, options),
  delete: (url, options) => request('DELETE', url, options),
};

export default http;
