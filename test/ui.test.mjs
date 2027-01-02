import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { locateExe, isLoopbackAddress, isLoopbackHost, sameOriginIfPresent, cleanOutput, createActionHandler } from '../index.js';

test('host UI helper detects loopback addresses and cleans winget output', () => {
  assert.equal(isLoopbackAddress('127.0.0.1'), true);
  assert.equal(isLoopbackAddress('::1'), true);
  assert.equal(isLoopbackAddress('::ffff:127.0.0.1'), true);
  assert.equal(isLoopbackAddress('192.168.1.5'), false);
  assert.equal(isLoopbackAddress(undefined), false);
  assert.equal(cleanOutput('\u001b[32mFound\u001b[0m\r\n\r\nInstalled  '), 'Found\nInstalled');
  assert.equal(locateExe({ candidates: ['Z:\\definitely-missing\\Everything.exe'], pathEnv: '' }), null);
  assert.equal(isLoopbackHost('127.0.0.1:51921'), true);
  assert.equal(isLoopbackHost('127.0.4.1:80'), true);
  assert.equal(isLoopbackHost('localhost:51921'), true);
  assert.equal(isLoopbackHost('[::1]:51921'), true);
  assert.equal(isLoopbackHost('192.168.1.8:51921'), false);
  assert.equal(isLoopbackHost('example.com'), false);
  assert.equal(sameOriginIfPresent(undefined, '127.0.0.1:51921'), true);
  assert.equal(sameOriginIfPresent('', '127.0.0.1:51921'), true);
  assert.equal(sameOriginIfPresent('http://127.0.0.1:51921', '127.0.0.1:51921'), true);
  assert.equal(sameOriginIfPresent('https://example.com', 'example.com:443'), true);
  assert.equal(sameOriginIfPresent('http://example.com', '127.0.0.1:51921'), false);
  assert.equal(sameOriginIfPresent('null', '127.0.0.1:51921'), false);
});

test('action route validates origin, method and action', async (t) => {
  const server = createServer(createActionHandler());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  const origin = 'http://127.0.0.1:' + address.port;
  const url = origin + '/everything-mcp/actions';
  const post = (payload, headers = {}) => fetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json', origin, ...headers }, body: JSON.stringify(payload),
  });

  const status = await post({ action: 'status' });
  assert.equal(status.status, 200);
  const body = await status.json();
  assert.equal(body.platform, process.platform);
  assert.equal(typeof body.running, 'boolean');
  assert.equal(typeof body.installed, 'boolean');
  assert.equal(body.local, true);

  // Desktop forwards requests without Origin; that must be accepted.
  const noOrigin = await fetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'status' }),
  });
  assert.equal(noOrigin.status, 200);

  const crossOrigin = await post({ action: 'status' }, { origin: 'http://example.com' });
  assert.equal(crossOrigin.status, 403);
  const tooLarge = await post({ action: 'status', padding: 'x'.repeat(17000) });
  assert.equal(tooLarge.status, 413);
  const invalid = await post({ action: 'npm-install-anything' });
  assert.equal(invalid.status, 400);
  const wrongMethod = await fetch(url, { method: 'GET', headers: { origin } });
  assert.equal(wrongMethod.status, 405);
});

test('client module registers slots and renders on a minimal React harness', async () => {
  let definition;
  globalThis.window = { __ModuleLoader__: { load(value) { definition = value; } } };
  await import('../client.js');
  assert.equal(definition?.id, '@local/everything-mcp');

  const Fragment = Symbol('Fragment');
  let hookIndex = 0;
  const React = {
    Fragment,
    createElement(type, props, ...children) {
      return { type, props: { ...(props ?? {}), children } };
    },
    useState(initial) {
      hookIndex += 1;
      return [typeof initial === 'function' ? initial() : initial, () => {}];
    },
    useEffect() { hookIndex += 1; },
    useRef(initial) { hookIndex += 1; return { current: initial }; },
    useCallback(fn) { hookIndex += 1; return fn; },
  };
  const plugin = definition.factory((name) => { assert.equal(name, 'react'); return React; });
  assert.deepEqual(plugin.inject, ['slots', 'locale']);

  const registrations = [];
  let localeRegistered = false;
  const ctx = {
    effect(fn) { const dispose = fn(); assert.equal(typeof dispose, 'function'); return dispose; },
    locale: {
      register(ns, dict) { localeRegistered = ns === 'everythingUi' && Boolean(dict.zh?.settingsNav) && Boolean(dict.en?.settingsNav); return () => {}; },
      bind() { return (key) => key; },
    },
    slots: {
      inject(ownerKey, callback) { assert.equal(ownerKey, 'settings.section'); return callback(); },
      register(options, component) { registrations.push({ options, component }); return () => {}; },
    },
  };
  plugin.apply(ctx);
  assert.equal(localeRegistered, true);
  assert.deepEqual(registrations.map((entry) => entry.options.name), ['settings.section']);
  assert.equal(registrations[0].options.id, 'everything-search');
  assert.equal(registrations[0].options.label(), 'settingsNav');

  const render = (node) => {
    if (node === null || node === undefined || node === false || node === true) return '';
    if (Array.isArray(node)) return node.map(render).join(' ');
    if (typeof node !== 'object') return String(node);
    if (node.type === 'style') return '';
    if (typeof node.type === 'function') {
      hookIndex = 0;
      const output = node.type(node.props);
      assert.ok(hookIndex >= 0);
      return render(output);
    }
    return render(node.props?.children);
  };
  const t = (key) => key;
  const settingsText = render(registrations[0].component({ t }));
  assert.match(settingsText, /settingsTitle/);
  assert.match(settingsText, /panelTitle/);
  assert.match(settingsText, /checking/);
});
