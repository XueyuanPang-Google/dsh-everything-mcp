import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { locateExe, isLoopbackAddress, cleanOutput, createActionHandler } from '../index.js';

test('host UI helper detects loopback addresses and cleans winget output', () => {
  assert.equal(isLoopbackAddress('127.0.0.1'), true);
  assert.equal(isLoopbackAddress('::1'), true);
  assert.equal(isLoopbackAddress('::ffff:127.0.0.1'), true);
  assert.equal(isLoopbackAddress('192.168.1.5'), false);
  assert.equal(isLoopbackAddress(undefined), false);
  assert.equal(cleanOutput('\u001b[32mFound\u001b[0m\r\n\r\nInstalled  '), 'Found\nInstalled');
  assert.equal(locateExe({ candidates: ['Z:\\definitely-missing\\Everything.exe'], pathEnv: '' }), null);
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

  const crossOrigin = await post({ action: 'status' }, { origin: 'http://example.com' });
  assert.equal(crossOrigin.status, 403);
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
      inject(ownerKey, callback) { assert.ok(['plugins.detail.section', 'settings.section', 'plugins.bundle.activation'].includes(ownerKey)); return callback(); },
      register(options, component) { registrations.push({ options, component }); return () => {}; },
    },
  };
  plugin.apply(ctx);
  assert.equal(localeRegistered, true);
  assert.deepEqual(registrations.map((entry) => entry.options.name), ['plugins.detail.section', 'settings.section', 'plugins.bundle.activation']);
  assert.equal(registrations[0].options.id, 'everything-environment');
  assert.equal(registrations[1].options.id, 'everything-search');
  assert.equal(registrations[2].options.key, '@local/everything-mcp');
  assert.equal(registrations[1].options.label(), 'settingsNav');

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
  const byName = Object.fromEntries(registrations.map((entry) => [entry.options.name, entry.component]));
  const t = (key) => key;
  const detail = byName['plugins.detail.section'];
  assert.equal(render(detail({ t, subject: { kind: 'bundle', pkg: { name: '@other/plugin' } } })), '');
  const detailText = render(detail({ t, subject: { kind: 'bundle', pkg: { name: '@local/everything-mcp' } } }));
  assert.match(detailText, /panelTitle/);
  assert.match(detailText, /checking/);
  const settingsText = render(byName['settings.section']({ t }));
  assert.match(settingsText, /settingsTitle/);
  const activationText = render(byName['plugins.bundle.activation']({ t, onDismiss() {}, onOpenDetails() {} }));
  assert.match(activationText, /activationTitle/);
});
