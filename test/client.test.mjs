import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

let definition;
globalThis.window = { __ModuleLoader__: { load(value) { definition = value; } } };
await import('../client.js');

let activeRuntime = null;

function flatten(children, out) {
  for (const child of children) {
    if (Array.isArray(child)) flatten(child, out);
    else if (child !== null && child !== undefined && child !== false && child !== true) out.push(child);
  }
  return out;
}

function slot() {
  const rt = activeRuntime;
  const inst = rt.current;
  const idx = inst.index;
  inst.index += 1;
  return { rt, inst, idx };
}

function sameDeps(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (!Object.is(a[i], b[i])) return false;
  return true;
}

const React = {
  Fragment: Symbol('Fragment'),
  createElement(type, props, ...children) {
    return { type, props: { ...(props || {}), children: flatten(children, []) } };
  },
  useState(initial) {
    const { rt, inst, idx } = slot();
    if (!(idx in inst.hooks)) inst.hooks[idx] = typeof initial === 'function' ? initial() : initial;
    const setState = (value) => {
      const prev = inst.hooks[idx];
      const next = typeof value === 'function' ? value(prev) : value;
      if (Object.is(next, prev)) return;
      inst.hooks[idx] = next;
      rt.dirty = true;
      if (!rt.rendering && !rt.scheduled) {
        rt.scheduled = true;
        queueMicrotask(() => { rt.scheduled = false; if (rt.dirty && rt.rootComponent) rt.render(); });
      }
    };
    return [inst.hooks[idx], setState];
  },
  useRef(initial) {
    const { inst, idx } = slot();
    if (!(idx in inst.hooks)) inst.hooks[idx] = { current: initial };
    return inst.hooks[idx];
  },
  useCallback(fn, deps) {
    const { inst, idx } = slot();
    const prev = inst.hooks[idx];
    if (prev && sameDeps(prev.deps, deps)) return prev.fn;
    inst.hooks[idx] = { fn, deps };
    return fn;
  },
  useEffect(fn, deps) {
    const { inst, idx } = slot();
    const prev = inst.hooks[idx];
    if (!prev) {
      inst.hooks[idx] = { kind: 'effect', fn, deps, cleanup: undefined, pending: true };
    } else if (!deps || !sameDeps(prev.deps, deps)) {
      prev.fn = fn;
      prev.deps = deps;
      prev.pending = true;
    }
  }
};

let registeredComponent = null;
let registeredDict = null;

const plugin = definition.factory((name) => { assert.equal(name, 'react'); return React; });
const localeCalls = [];
const slotCalls = [];
plugin.apply({
  effect(fn) {
    const dispose = fn();
    assert.equal(typeof dispose, 'function');
    return dispose;
  },
  locale: {
    register(ns, dict) {
      localeCalls.push({ ns, dict });
      registeredDict = dict;
      return () => {};
    },
    bind(ns) {
      assert.equal(ns, 'everythingUi');
      return (key) => registeredDict.en[key];
    }
  },
  slots: {
    inject(owner, callback) {
      assert.ok(['settings.section', 'settings.section.icon', 'plugins.bundle.settings'].includes(owner), owner);
      return callback();
    },
    register(options, component) {
      slotCalls.push({ options, component });
      if (options.name === 'settings.section') registeredComponent = component;
      return () => {};
    }
  }
});

function tFor(locale) {
  return (key) => {
    const value = registeredDict[locale][key];
    assert.equal(typeof value, 'string', 'missing key ' + locale + '.' + key);
    return value;
  };
}

function jsonResponse(data, status) {
  const code = status === undefined ? 200 : status;
  return { ok: code >= 200 && code < 300, status: code, async json() { return data; } };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function createRuntime(handler) {
  const rt = {
    current: null,
    instances: new Map(),
    dirty: false,
    scheduled: false,
    rendering: false,
    rootTree: null,
    rootComponent: null,
    rootProps: null,
    prevRefs: new Map(),
    newRefs: new Map(),
    fetchCalls: [],
    handler,
    docListeners: new Map()
  };
  rt.document = {
    activeElement: null,
    visibilityState: 'visible',
    body: { tag: 'body' },
    addEventListener(type, fn) {
      if (!rt.docListeners.has(type)) rt.docListeners.set(type, []);
      rt.docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = rt.docListeners.get(type) || [];
      const next = list.filter((item) => item !== fn);
      if (next.length === 0) rt.docListeners.delete(type);
      else rt.docListeners.set(type, next);
    },
    dispatchEvent(event) {
      for (const fn of [...(rt.docListeners.get(event.type) || [])]) fn(event);
    },
    createElement() {
      return { style: {}, value: '', setAttribute() {}, select() {}, setSelectionRange() {}, remove() {} };
    },
    execCommand() { return false; }
  };
  rt.document.activeElement = rt.document.body;
  rt.flushEffects = () => {
    for (const inst of rt.instances.values()) {
      for (const hook of inst.hooks) {
        if (!hook || hook.kind !== 'effect' || !hook.pending) continue;
        hook.pending = false;
        if (typeof hook.cleanup === 'function') {
          const cleanup = hook.cleanup;
          hook.cleanup = undefined;
          cleanup();
        }
        const out = hook.fn();
        hook.cleanup = typeof out === 'function' ? out : undefined;
      }
    }
  };
  const renderNode = (node, path) => {
    if (node === null || node === undefined || node === false || node === true) return null;
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map((child, index) => renderNode(child, path + '/' + index));
    const { type, props } = node;
    if (type === React.Fragment) return renderNode(props.children, path + '/f');
    if (typeof type === 'function') {
      const key = path + '/c:' + (type.name || 'anonymous');
      let inst = rt.instances.get(key);
      if (!inst) { inst = { hooks: [], index: 0 }; rt.instances.set(key, inst); }
      const prev = rt.current;
      rt.current = inst;
      inst.index = 0;
      let output;
      try { output = type(props); } finally { rt.current = prev; }
      return renderNode(output, key);
    }
    const element = { type, key: props.key };
    const cleanProps = { ...props };
    delete cleanProps.children;
    delete cleanProps.ref;
    element.props = cleanProps;
    element.focus = () => {
      if (element.props.disabled) return;
      rt.document.activeElement = element;
    };
    if (props.ref && typeof props.ref === 'object') rt.newRefs.set(props.ref, element);
    element.parentElement = null;
    element.contains = (node) => {
      for (let current = node; current; current = current.parentElement) {
        if (current === element) return true;
      }
      return false;
    };
    element.children = props.children === undefined ? [] : renderNode(props.children, path + '/' + String(type));
    for (const child of element.children) {
      if (child && typeof child === 'object') child.parentElement = element;
    }
    return element;
  };
  rt.render = () => {
    if (!rt.rootComponent) return;
    activeRuntime = rt;
    rt.dirty = false;
    rt.newRefs = new Map();
    rt.rendering = true;
    let tree;
    try {
      tree = renderNode(React.createElement(rt.rootComponent, rt.rootProps), 'root');
    } finally {
      rt.rendering = false;
    }
    rt.rootTree = tree;
    for (const [ref, oldEl] of rt.prevRefs) {
      const newEl = rt.newRefs.get(ref);
      if (newEl !== oldEl && rt.document.activeElement === oldEl) rt.document.activeElement = newEl || rt.document.body;
    }
    for (const [ref, oldEl] of rt.prevRefs) {
      if (rt.newRefs.get(ref) !== oldEl && ref.current === oldEl) ref.current = null;
    }
    for (const [ref, newEl] of rt.newRefs) ref.current = newEl;
    rt.prevRefs = rt.newRefs;
    rt.flushEffects();
  };
  rt.mount = (component, props) => {
    rt.rootComponent = component;
    rt.rootProps = props;
    rt.render();
    return rt;
  };
  rt.unmount = () => {
    for (const inst of rt.instances.values()) {
      for (const hook of inst.hooks) {
        if (hook && hook.kind === 'effect' && typeof hook.cleanup === 'function') {
          const cleanup = hook.cleanup;
          hook.cleanup = undefined;
          cleanup();
        }
      }
    }
    for (const [ref, el] of rt.prevRefs) if (ref.current === el) ref.current = null;
    rt.prevRefs = new Map();
    rt.instances.clear();
    rt.rootTree = null;
    rt.rootComponent = null;
  };
  rt.fetch = async (url, init) => {
    const action = init && init.body ? JSON.parse(init.body).action : null;
    const call = { url, init, action, signal: init ? init.signal : undefined };
    rt.fetchCalls.push(call);
    return rt.handler(call, rt);
  };
  return rt;
}

async function flush(rt) {
  for (let i = 0; i < 40; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
    if (rt.dirty) rt.render();
    if (!rt.dirty) {
      await new Promise((resolve) => setImmediate(resolve));
      if (!rt.dirty) return;
      rt.render();
    }
  }
  throw new Error('runtime did not settle');
}

function withGlobals(rt) {
  const saved = {
    fetch: globalThis.fetch,
    document: Object.getOwnPropertyDescriptor(globalThis, 'document'),
    navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  };
  globalThis.fetch = rt.fetch;
  Object.defineProperty(globalThis, 'document', { value: rt.document, configurable: true, writable: true });
  return () => {
    if (saved.fetch === undefined) delete globalThis.fetch; else globalThis.fetch = saved.fetch;
    if (saved.document === undefined) delete globalThis.document;
    else Object.defineProperty(globalThis, 'document', saved.document);
    if (saved.navigator === undefined) delete globalThis.navigator;
    else Object.defineProperty(globalThis, 'navigator', saved.navigator);
  };
}

function setNavigator(value) {
  Object.defineProperty(globalThis, 'navigator', { value, configurable: true, writable: true });
}

function allNodes(node, predicate, out) {
  const found = out || [];
  if (node === null || node === undefined) return found;
  if (Array.isArray(node)) {
    for (const child of node) allNodes(child, predicate, found);
    return found;
  }
  if (typeof node === 'string') return found;
  if (predicate(node)) found.push(node);
  if (node.children) allNodes(node.children, predicate, found);
  return found;
}

function textOf(node) {
  if (node === null || node === undefined || node === false) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (node.type === 'style') return '';
  return textOf(node.children);
}

function visibleNodes(node, predicate, out) {
  const found = out || [];
  if (node === null || node === undefined || typeof node === 'string') return found;
  if (Array.isArray(node)) {
    for (const child of node) visibleNodes(child, predicate, found);
    return found;
  }
  if (node.props && (node.props.hidden === true || node.props.hidden === '')) return found;
  if (predicate(node)) found.push(node);
  if (node.children) visibleNodes(node.children, predicate, found);
  return found;
}

function buttons(tree) {
  return visibleNodes(tree, (node) => node.type === 'button');
}

function buttonByText(tree, text) {
  return buttons(tree).find((node) => textOf(node) === text) || null;
}

function click(node) {
  assert.ok(node && typeof node.props.onClick === 'function', 'clickable node');
  node.props.onClick({ preventDefault() {}, stopPropagation() {} });
}

const updateInfoPayload = {
  ok: true,
  checkedAt: '2027-01-03T00:00:00.000Z',
  es: { currentVersion: '1.1.0.27', latestVersion: '1.1.1.40', updateAvailable: true, source: 'bundled', assetName: 'ES-1.1.1.40.x64.zip', size: 119132, error: null },
  everything: {
    currentVersion: '1.5.0.1427b',
    stable: { version: '1.4.1.1032', fileName: 'Everything-1.4.1.1032.x64-Setup.exe', url: 'https://www.voidtools.com/Everything-1.4.1.1032.x64-Setup.exe', sha256: 'a'.repeat(64), updateAvailable: false },
    beta: { version: '1.5.0.1427b', fileName: 'Everything-1.5.0.1427b.x64-Setup.exe', url: 'https://www.voidtools.com/Everything-1.5.0.1427b.x64-Setup.exe', sha256: 'b'.repeat(64), updateAvailable: false },
    error: null
  },
  errors: []
};

const missingStatus = {
  platform: 'win32',
  installed: false,
  running: false,
  wingetAvailable: true,
  downloadDir: 'C:\\Users\\dev\\Downloads\\Everything',
  websiteUrl: 'https://www.voidtools.com/',
  downloadUrl: 'https://www.voidtools.com/downloads/',
  local: true
};

test('registers settings, icon and bundle settings entries with all DSH built-in locales and clean dictionaries', async () => {
  assert.equal(definition.id, '@local/everything-mcp');
  assert.deepEqual(plugin.inject, ['slots', 'locale']);
  assert.equal(localeCalls.length, 1);
  assert.equal(localeCalls[0].ns, 'everythingUi');
  assert.equal(slotCalls.length, 3);
  const sectionCall = slotCalls.find((call) => call.options.name === 'settings.section');
  const iconCall = slotCalls.find((call) => call.options.name === 'settings.section.icon');
  const bundleCall = slotCalls.find((call) => call.options.name === 'plugins.bundle.settings');
  assert.ok(sectionCall && iconCall && bundleCall);
  assert.equal(sectionCall.options.id, 'everything-search');
  assert.equal(sectionCall.options.order, 35);
  assert.equal(sectionCall.options.locale, 'everythingUi');
  assert.equal(sectionCall.options.label(), 'Everything search');
  assert.equal(iconCall.options.id, 'everything-search', 'icon id must match the settings section id');
  assert.equal(iconCall.options.locale, undefined);
  assert.equal(bundleCall.options.id, 'everything-environment');
  assert.equal(bundleCall.options.order, 20);
  assert.equal(bundleCall.options.locale, 'everythingUi');
  assert.equal(bundleCall.options.label, undefined);
  const dict = localeCalls[0].dict;
  assert.deepEqual(Object.keys(dict).sort(), ['de', 'en', 'es', 'fr', 'ja', 'pt', 'ru', 'zh']);
  const enKeys = Object.keys(dict.en).sort();
  for (const locale of Object.keys(dict)) {
    assert.deepEqual(Object.keys(dict[locale]).sort(), enKeys, 'keys of ' + locale);
    for (const key of enKeys) {
      assert.equal(typeof dict[locale][key], 'string', locale + '.' + key);
      assert.ok(dict[locale][key].trim().length > 0, locale + '.' + key);
    }
  }
  const placeholders = (value) => [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort().join(',');
  for (const key of enKeys) {
    for (const locale of Object.keys(dict)) {
      assert.equal(placeholders(dict[locale][key]), placeholders(dict.en[key]), 'placeholders ' + locale + '.' + key);
    }
  }
  for (const locale of Object.keys(dict)) {
    assert.ok(dict[locale].missingCustom.includes('DSH'), 'missingCustom tells ' + locale + ' users to restart DSH');
  }
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
  assert.ok(source.trimStart().startsWith('window.__ModuleLoader__.load({'), 'no top-level declarations outside the module factory');
  for (const key of enKeys) {
    assert.ok(source.split(key).length - 1 >= 9, 'unused dictionary key ' + key);
  }
  for (const removed of ['everything-ui-activation', 'everything-ui-section', 'activationTitle', 'openDetails', 'showLog', 'elementReady']) {
    assert.equal(source.includes(removed), false, 'removed token still present: ' + removed);
  }
  assert.match(source, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(source, /min-height: 38px/);
  assert.match(source, /overflow-wrap: anywhere/);
  assert.match(source, /@media \(max-width: 520px\)/);
});

test('accessible card, live regions, confirm focus, Escape handling and double-click guard', async () => {
  const installAnswer = deferred();
  const rt = createRuntime((call) => {
    if (call.action === 'status') return Promise.resolve(jsonResponse(missingStatus));
    if (call.action === 'updates') return Promise.resolve(jsonResponse(updateInfoPayload));
    if (call.action === 'install') return installAnswer.promise;
    return Promise.resolve(jsonResponse({ ok: false, code: 'invalid-action', message: 'Unknown action.' }, 400));
  });
  const restoreGlobals = withGlobals(rt);
  try {
    rt.mount(registeredComponent, { t: tFor('en') });
    await flush(rt);
    let tree = rt.rootTree;
    const section = allNodes(tree, (node) => node.type === 'section')[0];
    assert.ok(section);
    const labelledby = section.props['aria-labelledby'];
    const title = allNodes(tree, (node) => node.type === 'h3' && node.props.id === labelledby)[0];
    assert.ok(title, 'section title with matching id');
    assert.equal(textOf(title), 'Everything environment');
    assert.equal(textOf(allNodes(tree, (node) => node.type === 'h2')[0]), 'Everything search');
    const politeRegions = allNodes(tree, (node) => node.type === 'div' && node.props.role === 'status' && node.props['aria-live'] === 'polite');
    assert.ok(politeRegions.length >= 2, 'persistent polite live regions');
    const alertRegions = allNodes(tree, (node) => node.type === 'div' && node.props.role === 'alert' && node.props['aria-live'] === 'assertive');
    assert.equal(alertRegions.length, 1);
    assert.equal(textOf(alertRegions[0]), '', 'assertive live region exists while empty');
    const progress = politeRegions.find((node) => String(node.props.className).includes('everything-ui-progress'));
    assert.ok(progress, 'dedicated progress row');
    assert.equal(progress.props['aria-busy'], 'false');
    const progressSpinner = allNodes(progress, (node) => String(node.props.className || '').includes('everything-ui-spinner'));
    assert.equal(progressSpinner.length, 0);
    const installBtn = buttonByText(tree, 'Install Everything');
    assert.ok(installBtn);
    assert.equal(installBtn.props['aria-expanded'], 'false');
    assert.equal(installBtn.props['aria-disabled'], undefined);
    const confirmRegion = allNodes(tree, (node) => node.type === 'div' && node.props.role === 'region')[0];
    assert.ok(confirmRegion);
    assert.equal(confirmRegion.props.id, installBtn.props['aria-controls']);
    assert.equal(confirmRegion.props.hidden, true);
    assert.ok(confirmRegion.props['aria-labelledby']);
    const confirmText = allNodes(confirmRegion, (node) => node.props.id === confirmRegion.props['aria-labelledby'])[0];
    assert.ok(confirmText);
    assert.match(textOf(confirmText), /UAC/);

    click(installBtn);
    await flush(rt);
    tree = rt.rootTree;
    let region = allNodes(tree, (node) => node.type === 'div' && node.props.role === 'region')[0];
    assert.equal(region.props.hidden, false);
    assert.equal(buttonByText(tree, 'Install Everything').props['aria-expanded'], 'true');
    let confirmBtn = buttonByText(tree, 'Confirm install');
    assert.equal(rt.document.activeElement, confirmBtn, 'opening focuses the confirm button');
    assert.equal(confirmBtn.props['aria-describedby'], confirmRegion.props['aria-labelledby'], 'confirm button is described by the UAC warning');

    // A dialog opened above the card owns Escape while focus has moved outside the confirmation UI.
    const confirmFocus = rt.document.activeElement;
    rt.document.activeElement = rt.document.body;
    rt.document.dispatchEvent({ type: 'keydown', key: 'Escape', defaultPrevented: false, preventDefault() {}, stopPropagation() {} });
    await flush(rt);
    assert.equal(buttonByText(rt.rootTree, 'Install Everything').props['aria-expanded'], 'true', 'Escape outside the confirmation UI is ignored');
    rt.document.activeElement = confirmFocus;
    region = allNodes(rt.rootTree, (node) => node.type === 'div' && node.props.role === 'region')[0];

    region.props.onKeyDown({ key: 'Escape', defaultPrevented: false, preventDefault() {}, stopPropagation() {} });
    await flush(rt);
    tree = rt.rootTree;
    region = allNodes(tree, (node) => node.type === 'div' && node.props.role === 'region')[0];
    assert.equal(region.props.hidden, true);
    assert.equal(buttonByText(tree, 'Install Everything').props['aria-expanded'], 'false');
    assert.equal(rt.document.activeElement, buttonByText(tree, 'Install Everything'), 'cancel returns focus to install');

    click(buttonByText(tree, 'Install Everything'));
    await flush(rt);
    assert.equal(rt.docListeners.get('keydown').length, 1, 'document Escape listener attached while open');
    rt.document.dispatchEvent({ type: 'keydown', key: 'Escape', defaultPrevented: false, preventDefault() {}, stopPropagation() {} });
    await flush(rt);
    tree = rt.rootTree;
    assert.equal(buttonByText(tree, 'Install Everything').props['aria-expanded'], 'false');
    assert.equal(rt.document.activeElement, buttonByText(tree, 'Install Everything'));
    assert.equal(rt.docListeners.has('keydown'), false, 'document Escape listener cleaned up');

    click(buttonByText(tree, 'Install Everything'));
    await flush(rt);
    tree = rt.rootTree;
    confirmBtn = buttonByText(tree, 'Confirm install');
    // Two synchronous clicks before React has rendered pending must still run one action.
    click(confirmBtn);
    click(confirmBtn);
    await flush(rt);
    assert.equal(rt.fetchCalls.filter((call) => call.action === 'install').length, 1, 'synchronous reentry blocked');
    tree = rt.rootTree;
    const busyInstall = buttonByText(tree, 'Installing through winget. A UAC prompt may appear…');
    assert.ok(busyInstall, 'install button shows progress label');
    assert.equal(busyInstall.props['aria-disabled'], 'true');
    assert.equal(installBtn === busyInstall, false);
    assert.equal(rt.document.activeElement, busyInstall, 'confirm returns focus to the install button while pending');
    const busyProgress = allNodes(tree, (node) => node.type === 'div' && String(node.props.className || '').includes('everything-ui-progress'))[0];
    assert.equal(busyProgress.props['aria-busy'], 'true');
    assert.match(textOf(busyProgress), /Installing through winget/);
    const spinner = allNodes(busyProgress, (node) => String(node.props.className || '').includes('everything-ui-spinner'))[0];
    assert.ok(spinner);
    assert.equal(spinner.props['aria-hidden'], 'true');

    const runningStatus = { ...missingStatus, installed: true, running: true, exePath: 'C:\\Program Files\\Everything\\Everything.exe', everythingVersion: '1.4.1' };
    installAnswer.resolve(jsonResponse({ ok: true, message: 'Everything installation finished.', output: 'Found Everything [voidtools.Everything]', status: runningStatus }));
    await flush(rt);
    tree = rt.rootTree;
    const resultTitle = allNodes(tree, (node) => node.type === 'p' && String(node.props.className || '').includes('everything-ui-result-title'))[0];
    assert.equal(textOf(resultTitle), 'Everything installation finished.');
    assert.match(textOf(buttonByText(tree, 'Check again') || { children: [] }), /Check again/);
    const resultDetails = allNodes(tree, (node) => node.type === 'details')[0];
    assert.ok(resultDetails, 'raw host text is folded into details');
    assert.equal(textOf(allNodes(resultDetails, (node) => node.type === 'summary')[0]), 'Technical details');
    assert.match(textOf(resultDetails), /raw output|Everything installation finished|voidtools\.Everything/);
    const statusHeading = allNodes(tree, (node) => node.type === 'h4')[0];
    assert.equal(textOf(statusHeading), 'Everything is running');
    assert.equal(rt.document.activeElement, statusHeading, 'focus moves to status when the install button disappears');
    assert.equal(rt.docListeners.has('keydown'), false);
  } finally {
    rt.unmount();
    restoreGlobals();
  }
});

test('remote status keeps local-only logic and hides local actions', async () => {
  const remoteStatus = { platform: 'win32', installed: false, running: false, wingetAvailable: true, websiteUrl: 'https://www.voidtools.com/', downloadUrl: 'https://www.voidtools.com/downloads/', local: false };
  const rt = createRuntime(() => Promise.resolve(jsonResponse(remoteStatus)));
  const restoreGlobals = withGlobals(rt);
  try {
    rt.mount(registeredComponent, { t: tFor('en') });
    await flush(rt);
    const tree = rt.rootTree;
    const labels = buttons(tree).map(textOf);
    assert.deepEqual(labels, ['Check again']);
    assert.equal(buttonByText(tree, 'Install Everything'), null);
    assert.equal(buttonByText(tree, 'Copy winget command'), null);
    const hrefs = allNodes(tree, (node) => node.type === 'a').map((node) => node.props.href);
    assert.deepEqual(hrefs.slice().sort(), ['https://www.voidtools.com/', 'https://www.voidtools.com/downloads/']);
    const text = textOf(tree);
    assert.match(text, /Install, download, start, and copying the winget command are only available/);
    assert.equal(text.includes('Set EVERYTHING_EXE_PATH'), false, 'remote redaction must not look like a custom install');
    const progress = allNodes(tree, (node) => node.type === 'div' && String(node.props.className || '').includes('everything-ui-progress'))[0];
    assert.equal(progress.props['aria-busy'], 'false');
  } finally {
    rt.unmount();
    restoreGlobals();
  }
});

test('check failure keeps official links, localizes the error and folds raw network text', async () => {
  const rt = createRuntime(() => Promise.reject(new Error('connect ECONNREFUSED 127.0.0.1:51921 raw')));
  const restoreGlobals = withGlobals(rt);
  try {
    rt.mount(registeredComponent, { t: tFor('zh') });
    await flush(rt);
    const tree = rt.rootTree;
    assert.match(textOf(tree), /检测失败/);
    assert.match(textOf(tree), /无法连接本机 Everything 辅助服务/);
    const errorRegion = allNodes(tree, (node) => node.type === 'div' && node.props.role === 'alert')[0];
    assert.ok(errorRegion);
    const title = allNodes(errorRegion, (node) => node.type === 'p')[0];
    assert.equal(textOf(title), registeredDict.zh.errNetwork);
    assert.equal(textOf(title).includes('ECONNREFUSED'), false);
    const details = allNodes(errorRegion, (node) => node.type === 'details')[0];
    assert.ok(details);
    assert.match(textOf(details), /ECONNREFUSED/);
    assert.match(textOf(details), /code: network/);
    const hrefs = allNodes(tree, (node) => node.type === 'a').map((node) => node.props.href).sort();
    assert.deepEqual(hrefs, ['https://www.voidtools.com/', 'https://www.voidtools.com/downloads/']);
    assert.ok(buttonByText(tree, '重新检测'));
  } finally {
    rt.unmount();
    restoreGlobals();
  }
});

test('host and HTTP error bodies stay localized in the primary text and raw details stay folded', async () => {
  const rt = createRuntime((call) => {
    if (call.action === 'status') return Promise.resolve(jsonResponse(missingStatus));
    if (call.action === 'download') {
      return Promise.resolve(jsonResponse({
        ok: false, code: 'winget-failed', exitCode: 1,
        message: 'winget download failed (exit 1).',
        output: 'raw winget stderr line',
        status: missingStatus
      }));
    }
    return Promise.resolve(jsonResponse({ ok: false, code: 'forbidden', message: 'Cross-origin requests are not allowed.' }, 403));
  });
  const restoreGlobals = withGlobals(rt);
  try {
    rt.mount(registeredComponent, { t: tFor('en') });
    await flush(rt);
    click(buttonByText(rt.rootTree, 'Download installer'));
    await flush(rt);
    let tree = rt.rootTree;
    const result = allNodes(tree, (node) => node.type === 'div' && String(node.props.className || '').includes('everything-ui-result'))[0];
    assert.ok(result);
    const title = allNodes(result, (node) => node.type === 'p')[0];
    assert.equal(textOf(title), registeredDict.en.wingetFailed);
    assert.equal(textOf(title).includes('raw winget'), false);
    const details = allNodes(result, (node) => node.type === 'details')[0];
    assert.ok(details);
    const detailsText = textOf(details);
    assert.match(detailsText, /code: winget-failed/);
    assert.match(detailsText, /exitCode: 1/);
    assert.match(detailsText, /message: winget download failed \(exit 1\)\./);
    assert.match(detailsText, /raw winget stderr line/);
    assert.equal(textOf(tree).includes('raw winget stderr line'), true, 'raw text exists only inside details');

    rt.unmount();
    rt.handler = (call) => call.action === 'status'
      ? Promise.resolve(jsonResponse(missingStatus))
      : Promise.resolve(jsonResponse({ ok: false, code: 'forbidden', message: 'Cross-origin requests are not allowed.' }, 403));
    rt.mount(registeredComponent, { t: tFor('en') });
    await flush(rt);
    click(buttonByText(rt.rootTree, 'Download installer'));
    await flush(rt);
    tree = rt.rootTree;
    const alert = allNodes(tree, (node) => node.type === 'div' && node.props.role === 'alert')[0];
    assert.equal(textOf(allNodes(alert, (node) => node.type === 'p')[0]), registeredDict.en.errForbidden);
    const httpDetails = allNodes(alert, (node) => node.type === 'details')[0];
    assert.ok(httpDetails);
    assert.match(textOf(httpDetails), /Cross-origin requests are not allowed/);
    assert.match(textOf(httpDetails), /HTTP 403/);
    assert.match(textOf(httpDetails), /status: 403/);
  } finally {
    rt.unmount();
    restoreGlobals();
  }
});

test('missingCustom appears once and download note uses status.downloadDir', async () => {
  const customMissing = { ...missingStatus, installed: true, running: false, exePath: undefined, downloadDir: 'D:\\Portable\\Custom Downloads\\Everything', everythingVersion: '1.4.1' };
  const rt = createRuntime(() => Promise.resolve(jsonResponse(customMissing)));
  const restoreGlobals = withGlobals(rt);
  try {
    rt.mount(registeredComponent, { t: tFor('en') });
    await flush(rt);
    const tree = rt.rootTree;
    const text = textOf(tree);
    const occurrences = text.split('Set EVERYTHING_EXE_PATH').length - 1;
    assert.equal(occurrences, 1, 'missingCustom is not repeated in meta and notes');
    assert.match(text, /The installer is saved under D:\\Portable\\Custom Downloads\\Everything/);
    assert.equal(text.includes('C:\\Users\\dev\\Downloads\\Everything'), false, 'note uses status.downloadDir rather than the host default');
    assert.ok(buttonByText(tree, 'Start Everything'));
    assert.equal(buttonByText(tree, 'Install Everything'), null);
  } finally {
    rt.unmount();
    restoreGlobals();
  }
});

test('copy winget command entry copies the command and clears its reset timer on unmount', async () => {
  const copied = [];
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  const timers = [];
  const cleared = [];
  globalThis.setTimeout = (fn, ms) => { const id = 900 + timers.length; timers.push({ id, fn, ms }); return id; };
  globalThis.clearTimeout = (id) => { cleared.push(id); };
  const rt = createRuntime(() => Promise.resolve(jsonResponse(missingStatus)));
  const restoreGlobals = withGlobals(rt);
  setNavigator({ clipboard: { async writeText(text) { copied.push(text); } } });
  try {
    rt.mount(registeredComponent, { t: tFor('en') });
    await flush(rt);
    const copyBtn = buttonByText(rt.rootTree, 'Copy winget command');
    assert.ok(copyBtn);
    click(copyBtn);
    await flush(rt);
    assert.equal(copied.length, 1);
    assert.match(copied[0], /^winget install --id voidtools\.Everything --exact --source winget /);
    assert.match(copied[0], /--accept-package-agreements/);
    assert.match(copied[0], /--silent/);
    assert.ok(buttonByText(rt.rootTree, 'Copied'));
    const progress = allNodes(rt.rootTree, (node) => node.type === 'div' && String(node.props.className || '').includes('everything-ui-progress'))[0];
    assert.match(textOf(progress), /Copied/);
    assert.equal(progress.props['aria-busy'], 'false');
    assert.equal(timers.length, 1);
    rt.unmount();
    assert.deepEqual(cleared, [timers[0].id], 'copy reset timer cleared on unmount');
  } finally {
    rt.unmount();
    restoreGlobals();
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  }
});

test('auto polling registers and cleans up its timer, skips hidden tabs, and ignores stale status responses', async () => {
  const originalSetInterval = globalThis.setInterval;
  const originalClearInterval = globalThis.clearInterval;
  const intervals = [];
  const cleared = [];
  globalThis.setInterval = (fn, ms) => { const id = 500 + intervals.length; intervals.push({ id, fn, ms }); return id; };
  globalThis.clearInterval = (id) => { cleared.push(id); };
  const secondStatus = deferred();
  let statusCalls = 0;
  const installDeferred = deferred();
  const rt = createRuntime((call) => {
    if (call.action === 'status') {
      statusCalls += 1;
      if (statusCalls === 1) return Promise.resolve(jsonResponse(missingStatus));
      return secondStatus.promise;
    }
    if (call.action === 'install') return installDeferred.promise;
    return Promise.resolve(jsonResponse({ ok: false, code: 'invalid-action', message: 'Unknown action.' }, 400));
  });
  const restoreGlobals = withGlobals(rt);
  try {
    rt.mount(registeredComponent, { t: tFor('en') });
    await flush(rt);
    assert.equal(intervals.length, 1, 'polling timer registered while Everything is missing');
    assert.equal(intervals[0].ms, 8000);
    assert.equal(rt.docListeners.get('visibilitychange').length, 1);
    // Hidden tab ticks do no work.
    rt.document.visibilityState = 'hidden';
    intervals[0].fn();
    await flush(rt);
    assert.equal(rt.fetchCalls.length, 1);
    rt.document.visibilityState = 'visible';
    // A poll request is now in flight (deferred), then an install action invalidates it.
    intervals[0].fn();
    await flush(rt);
    assert.equal(rt.fetchCalls.length, 2);
    const pollSignal = rt.fetchCalls[1].signal;
    assert.ok(pollSignal, 'polling status uses AbortController');
    click(buttonByText(rt.rootTree, 'Install Everything'));
    await flush(rt);
    click(buttonByText(rt.rootTree, 'Confirm install'));
    await flush(rt);
    assert.equal(rt.fetchCalls.filter((call) => call.action === 'install').length, 1);
    assert.equal(pollSignal.aborted, true, 'pending action aborts in-flight status request');
    const runningStatus = { ...missingStatus, installed: true, running: true, exePath: 'C:\\Program Files\\Everything\\Everything.exe' };
    installDeferred.resolve(jsonResponse({ ok: true, message: 'Everything installation finished.', status: runningStatus }));
    await flush(rt);
    assert.match(textOf(rt.rootTree), /Everything is running/);
    assert.ok(cleared.includes(intervals[0].id), 'polling timer cleared once running');
    assert.equal(rt.docListeners.has('visibilitychange'), false);
    // The stale older status response arrives late and must be ignored.
    secondStatus.resolve(jsonResponse(missingStatus));
    await flush(rt);
    assert.match(textOf(rt.rootTree), /Everything is running/);
    assert.equal(textOf(rt.rootTree).includes('Everything was not found'), false);
  } finally {
    rt.unmount();
    restoreGlobals();
    globalThis.setInterval = originalSetInterval;
    globalThis.clearInterval = originalClearInterval;
  }
});

test('host verification failures verify-failed and download-empty are localized with folded raw messages', async () => {
  const rt = createRuntime((call) => {
    if (call.action === 'status') return Promise.resolve(jsonResponse(missingStatus));
    if (call.action === 'download') {
      return Promise.resolve(jsonResponse({ ok: false, code: 'download-empty', message: 'winget reported success, but no new installer files appeared.', status: missingStatus }));
    }
    if (call.action === 'install') {
      return Promise.resolve(jsonResponse({ ok: false, code: 'verify-failed', message: 'winget reported success, but Everything was not detected afterwards.', status: missingStatus }));
    }
    return Promise.resolve(jsonResponse({ ok: false, code: 'invalid-action', message: 'Unknown action.' }, 400));
  });
  const restoreGlobals = withGlobals(rt);
  try {
    rt.mount(registeredComponent, { t: tFor('en') });
    await flush(rt);
    click(buttonByText(rt.rootTree, 'Download installer'));
    await flush(rt);
    let tree = rt.rootTree;
    let result = allNodes(tree, (node) => node.type === 'div' && String(node.props.className || '').includes('everything-ui-result'))[0];
    assert.equal(textOf(allNodes(result, (node) => node.type === 'p')[0]), registeredDict.en.errDownloadEmpty);
    assert.match(textOf(allNodes(result, (node) => node.type === 'details')[0]), /no new installer files appeared/);
    assert.match(textOf(allNodes(result, (node) => node.type === 'details')[0]), /code: download-empty/);

    click(buttonByText(tree, 'Install Everything'));
    await flush(rt);
    click(buttonByText(rt.rootTree, 'Confirm install'));
    await flush(rt);
    tree = rt.rootTree;
    result = allNodes(tree, (node) => node.type === 'div' && String(node.props.className || '').includes('everything-ui-result'))[0];
    assert.equal(textOf(allNodes(result, (node) => node.type === 'p')[0]), registeredDict.en.errVerifyFailed);
    const details = allNodes(result, (node) => node.type === 'details')[0];
    assert.match(textOf(details), /Everything was not detected afterwards/);
    assert.match(textOf(details), /code: verify-failed/);
  } finally {
    rt.unmount();
    restoreGlobals();
  }
});

test('bundle settings slot renders only for this bundle and SVG gradients stay unique', async () => {
  const rt = createRuntime(() => Promise.resolve(jsonResponse(missingStatus)));
  const restoreGlobals = withGlobals(rt);
  try {
    const bundleCall = slotCalls.find((call) => call.options.name === 'plugins.bundle.settings');
    const iconCall = slotCalls.find((call) => call.options.name === 'settings.section.icon');
    const t = tFor('en');
    assert.equal(bundleCall.component({ t, subject: undefined }), null);
    assert.equal(bundleCall.component({ t, subject: { kind: 'row', pkg: { name: '@local/everything-mcp' }, row: {} } }), null);
    assert.equal(bundleCall.component({ t, subject: { kind: 'bundle', pkg: { name: 'another-bundle' } } }), null);

    rt.mount(bundleCall.component, { t, subject: { kind: 'bundle', pkg: { name: '@local/everything-mcp' } } });
    await flush(rt);
    const bundleTree = rt.rootTree;
    assert.equal(allNodes(bundleTree, (node) => node.type === 'h2').length, 0, 'no full-page heading inside the Settings tab');
    assert.equal(textOf(allNodes(bundleTree, (node) => node.type === 'h3')[0]), 'Everything environment');
    assert.equal(allNodes(bundleTree, (node) => node.type === 'style').length, 1);

    rt.unmount();
    rt.mount(registeredComponent, { t });
    await flush(rt);
    const gradients = allNodes(rt.rootTree, (node) => node.type === 'linearGradient');
    assert.equal(gradients.length, 2);
    const gradientIds = new Set(gradients.map((node) => node.props.id));
    assert.equal(gradientIds.size, 2, 'each Mark gets a unique gradient id');
    const gradientRects = allNodes(rt.rootTree, (node) => node.type === 'rect' && String(node.props.fill || '').startsWith('url(#'));
    assert.equal(gradientRects.length, 2);
    for (const rect of gradientRects) {
      const id = String(rect.props.fill).slice(5, -1);
      assert.ok(gradientIds.has(id), 'gradient reference resolves: ' + id);
    }

    rt.unmount();
    rt.mount(iconCall.component, { size: 16, active: true });
    const iconTree = rt.rootTree;
    assert.equal(iconTree.type, 'svg');
    assert.equal(iconTree.props.width, 16);
    assert.equal(iconTree.props.height, 16);
    assert.equal(iconTree.props['aria-hidden'], 'true');
  } finally {
    rt.unmount();
    restoreGlobals();
  }
});

test('silent polling keeps an action error visible until the user retries', async () => {
  const originalSetInterval = globalThis.setInterval;
  const originalClearInterval = globalThis.clearInterval;
  const intervals = [];
  globalThis.setInterval = (fn, ms) => { const id = 700 + intervals.length; intervals.push({ id, fn, ms }); return id; };
  globalThis.clearInterval = () => {};
  const rt = createRuntime((call) => {
    if (call.action === 'status') return Promise.resolve(jsonResponse(missingStatus));
    if (call.action === 'install') return Promise.reject(new Error('network down'));
    return Promise.resolve(jsonResponse({ ok: false, code: 'invalid-action', message: 'Unknown action.' }, 400));
  });
  const restoreGlobals = withGlobals(rt);
  try {
    rt.mount(registeredComponent, { t: tFor('en') });
    await flush(rt);
    assert.equal(intervals.length, 1);
    click(buttonByText(rt.rootTree, 'Install Everything'));
    await flush(rt);
    click(buttonByText(rt.rootTree, 'Confirm install'));
    await flush(rt);
    const alertText = () => textOf(allNodes(rt.rootTree, (node) => node.type === 'div' && node.props.role === 'alert')[0]);
    assert.ok(alertText().length > 0, 'action failure is announced');
    const before = alertText();
    intervals[0].fn();
    await flush(rt);
    assert.equal(alertText(), before, 'successful silent status refresh must not erase the action error');
    assert.ok(alertText().length > 0);
  } finally {
    rt.unmount();
    restoreGlobals();
    globalThis.setInterval = originalSetInterval;
    globalThis.clearInterval = originalClearInterval;
  }
});

function makeUpdateInfo(currentEverything, currentEs, esSource, esLatest = '1.1.1.40') {
  const stableAvailable = currentEverything !== '1.4.1.1032';
  const betaAvailable = currentEverything !== '1.5.0.1427b';
  return {
    ok: true,
    checkedAt: '2027-01-03T00:00:00.000Z',
    es: { currentVersion: currentEs, latestVersion: esLatest, updateAvailable: currentEs !== esLatest, source: esSource, assetName: 'ES-' + esLatest + '.x64.zip', size: 119132, error: null },
    everything: {
      currentVersion: currentEverything,
      stable: { version: '1.4.1.1032', fileName: 'Everything-1.4.1.1032.x64-Setup.exe', url: 'https://www.voidtools.com/Everything-1.4.1.1032.x64-Setup.exe', sha256: 'a'.repeat(64), updateAvailable: stableAvailable },
      beta: { version: '1.5.0.1427b', fileName: 'Everything-1.5.0.1427b.x64-Setup.exe', url: 'https://www.voidtools.com/Everything-1.5.0.1427b.x64-Setup.exe', sha256: 'b'.repeat(64), updateAvailable: betaAvailable },
      error: null
    },
    errors: []
  };
}

test('installed card checks updates, updates es.exe, resets it and updates Everything through confirmation', async () => {
  let esVersion = '1.1.0.27';
  let esSource = 'bundled';
  let everythingVersion = '1.4.1.1030';
  const actionCalls = [];
  const runningStatus = { ...missingStatus, installed: true, running: true, exePath: 'C:\\Program Files\\Everything\\Everything.exe' };
  const currentStatus = () => ({ ...runningStatus, everythingVersion, esVersion, esSource });
  const rt = createRuntime((call) => {
    const payload = JSON.parse(call.init.body);
    actionCalls.push(payload);
    if (call.action === 'status') return Promise.resolve(jsonResponse(currentStatus()));
    if (call.action === 'updates') return Promise.resolve(jsonResponse(makeUpdateInfo(everythingVersion, esVersion, esSource)));
    if (call.action === 'update-es') {
      esVersion = '1.1.1.40'; esSource = 'managed';
      return Promise.resolve(jsonResponse({ ok: true, version: '1.1.1.40', status: currentStatus() }));
    }
    if (call.action === 'reset-es') {
      esVersion = '1.1.0.27'; esSource = 'bundled';
      return Promise.resolve(jsonResponse({ ok: true, status: currentStatus() }));
    }
    if (call.action === 'update-everything') {
      if (payload.channel === 'stable') {
        everythingVersion = '1.4.1.1032';
        return Promise.resolve(jsonResponse({ ok: true, method: 'winget', version: '1.4.1.1032', channel: 'stable', status: currentStatus(), output: 'Successfully upgraded' }));
      }
      return Promise.resolve(jsonResponse({ ok: true, launched: true, method: 'installer', version: '1.5.0.1427b', channel: 'beta', path: 'C:\\Downloads\\Everything\\Updates\\Everything-1.5.0.1427b.x64-Setup.exe', downloadDir: 'C:\\Downloads\\Everything\\Updates', status: currentStatus() }));
    }
    return Promise.resolve(jsonResponse({ ok: false, code: 'invalid-action', message: 'Unknown action.' }, 400));
  });
  const restoreGlobals = withGlobals(rt);
  try {
    rt.mount(registeredComponent, { t: tFor('en') });
    await flush(rt);
    let tree = rt.rootTree;
    assert.ok(actionCalls.some((call) => call.action === 'updates'), 'auto-checks updates once installed');
    assert.equal(textOf(allNodes(tree, (node) => node.type === 'h5')[0]), 'Updates');
    assert.match(textOf(tree), /Current: 1\.4\.1\.1030/);
    assert.match(textOf(tree), /Latest: 1\.1\.1\.40/);
    assert.ok(buttonByText(tree, 'Update es.exe'));
    assert.ok(buttonByText(tree, 'Update to 1.4.1.1032'));
    assert.ok(buttonByText(tree, 'Update to 1.5.0.1427b'));

    const refreshCallsBefore = actionCalls.filter((call) => call.action === 'updates').length;
    click(buttonByText(tree, 'Check for updates'));
    await flush(rt);
    const refreshCalls = actionCalls.filter((call) => call.action === 'updates');
    assert.equal(refreshCalls.length, refreshCallsBefore + 1);
    assert.equal(refreshCalls[refreshCalls.length - 1].refresh, true);

    click(buttonByText(rt.rootTree, 'Update es.exe'));
    await flush(rt);
    tree = rt.rootTree;
    assert.ok(actionCalls.some((call) => call.action === 'update-es'));
    assert.equal(textOf(allNodes(tree, (node) => node.type === 'p' && String(node.props.className || '').includes('everything-ui-result-title'))[0]), 'es.exe was updated to 1.1.1.40.');
    assert.ok(buttonByText(tree, 'Restore bundled es.exe'));
    assert.equal(buttonByText(tree, 'Update es.exe'), null, 'no update button once es.exe is current');

    click(buttonByText(tree, 'Restore bundled es.exe'));
    await flush(rt);
    tree = rt.rootTree;
    let region = allNodes(tree, (node) => node.type === 'div' && node.props.role === 'region')[0];
    assert.equal(region.props.hidden, false);
    assert.match(textOf(region), /removes the downloaded managed es\.exe/);
    assert.ok(buttonByText(tree, 'Restore bundled'));
    click(buttonByText(tree, 'Restore bundled'));
    await flush(rt);
    tree = rt.rootTree;
    assert.ok(actionCalls.some((call) => call.action === 'reset-es'));
    assert.equal(textOf(allNodes(tree, (node) => node.type === 'p' && String(node.props.className || '').includes('everything-ui-result-title'))[0]), 'The bundled es.exe is in use again.');
    assert.ok(buttonByText(tree, 'Update es.exe'));

    click(buttonByText(tree, 'Update to 1.4.1.1032'));
    await flush(rt);
    tree = rt.rootTree;
    region = allNodes(tree, (node) => node.type === 'div' && node.props.role === 'region')[0];
    assert.match(textOf(region), /1\.4\.1\.1032/);
    assert.match(textOf(region), /Stable 1\.4/);
    click(buttonByText(tree, 'Confirm update'));
    await flush(rt);
    tree = rt.rootTree;
    assert.ok(actionCalls.some((call) => call.action === 'update-everything' && call.channel === 'stable'));
    assert.equal(textOf(allNodes(tree, (node) => node.type === 'p' && String(node.props.className || '').includes('everything-ui-result-title'))[0]), 'Everything was updated to 1.4.1.1032.');
    assert.equal(buttonByText(tree, 'Update to 1.4.1.1032'), null);
    assert.ok(buttonByText(tree, 'Update to 1.5.0.1427b'));

    click(buttonByText(tree, 'Update to 1.5.0.1427b'));
    await flush(rt);
    tree = rt.rootTree;
    region = allNodes(tree, (node) => node.type === 'div' && node.props.role === 'region')[0];
    assert.match(textOf(region), /1\.5\.0\.1427b/);
    assert.match(textOf(region), /Beta 1\.5/);
    click(buttonByText(tree, 'Confirm update'));
    await flush(rt);
    tree = rt.rootTree;
    assert.ok(actionCalls.some((call) => call.action === 'update-everything' && call.channel === 'beta'));
    assert.match(textOf(allNodes(tree, (node) => node.type === 'p' && String(node.props.className || '').includes('everything-ui-result-title'))[0]), /installer was launched/);
  } finally {
    rt.unmount();
    restoreGlobals();
  }
});

test('remote cards show update information without local update controls', async () => {
  const remoteStatus = { ...missingStatus, installed: true, running: true, local: false, everythingVersion: '1.4.1.1030' };
  const rt = createRuntime((call) => {
    if (call.action === 'status') return Promise.resolve(jsonResponse(remoteStatus));
    if (call.action === 'updates') return Promise.resolve(jsonResponse(makeUpdateInfo('1.4.1.1030', '1.1.0.27', 'bundled')));
    return Promise.resolve(jsonResponse({ ok: false, code: 'invalid-action', message: 'Unknown action.' }, 400));
  });
  const restoreGlobals = withGlobals(rt);
  try {
    rt.mount(registeredComponent, { t: tFor('en') });
    await flush(rt);
    const tree = rt.rootTree;
    assert.equal(textOf(allNodes(tree, (node) => node.type === 'h5')[0]), 'Updates');
    assert.ok(buttonByText(tree, 'Check for updates'));
    assert.equal(buttonByText(tree, 'Update es.exe'), null);
    assert.equal(buttonByText(tree, 'Update to 1.4.1.1032'), null);
    assert.equal(buttonByText(tree, 'Update to 1.5.0.1427b'), null);
    assert.match(textOf(tree), /only available on the machine running DSH/);
  } finally {
    rt.unmount();
    restoreGlobals();
  }
});

test('update check failures are localized with folded technical details', async () => {
  const runningStatus = { ...missingStatus, installed: true, running: true, exePath: 'C:\\Program Files\\Everything\\Everything.exe' };
  const rt = createRuntime((call) => {
    if (call.action === 'status') return Promise.resolve(jsonResponse(runningStatus));
    if (call.action === 'updates') return Promise.resolve(jsonResponse({ ok: false, code: 'internal', message: 'boom' }, 500));
    return Promise.resolve(jsonResponse({ ok: false, code: 'invalid-action', message: 'Unknown action.' }, 400));
  });
  const restoreGlobals = withGlobals(rt);
  try {
    rt.mount(registeredComponent, { t: tFor('en') });
    await flush(rt);
    const tree = rt.rootTree;
    const updates = allNodes(tree, (node) => String(node.props.className || '').includes('everything-ui-updates'))[0];
    assert.ok(updates);
    assert.match(textOf(updates), /Could not check for updates\./);
    assert.match(textOf(updates), /Technical details/);
    assert.match(textOf(updates), /code: internal/);
  } finally {
    rt.unmount();
    restoreGlobals();
  }
});

test('an outdated Host returning invalid-action explains how to reload the plugin', async () => {
  const runningStatus = { ...missingStatus, installed: true, running: true, exePath: 'C:\\Program Files\\Everything\\Everything.exe' };
  const rt = createRuntime((call) => {
    if (call.action === 'status') return Promise.resolve(jsonResponse(runningStatus));
    if (call.action === 'updates') return Promise.resolve(jsonResponse({ ok: false, code: 'invalid-action', message: 'Unknown action.' }, 400));
    return Promise.resolve(jsonResponse({ ok: false, code: 'invalid-action', message: 'Unknown action.' }, 400));
  });
  const restoreGlobals = withGlobals(rt);
  try {
    rt.mount(registeredComponent, { t: tFor('en') });
    await flush(rt);
    const updates = allNodes(rt.rootTree, (node) => String(node.props.className || '').includes('everything-ui-updates'))[0];
    assert.ok(updates);
    assert.match(textOf(updates), /Host plugin is still an older version/);
    assert.match(textOf(updates), /Disable and re-enable Everything search in Plugins/);
    assert.match(textOf(updates), /code: host-outdated/);
  } finally {
    rt.unmount();
    restoreGlobals();
  }
});

test('update progress shows phase and bytes and cancel sends cancel-update', async () => {
  const updateDeferred = deferred();
  const actionCalls = [];
  const runningStatus = { ...missingStatus, installed: true, running: true, exePath: 'C:\\Program Files\\Everything\\Everything.exe', everythingVersion: '1.5.0.1423b', esVersion: '1.1.1.40', esSource: 'managed' };
  const rt = createRuntime((call) => {
    const payload = JSON.parse(call.init.body);
    actionCalls.push(payload);
    if (call.action === 'status') return Promise.resolve(jsonResponse(runningStatus));
    if (call.action === 'updates') return Promise.resolve(jsonResponse(makeUpdateInfo('1.5.0.1423b', '1.1.1.40', 'managed')));
    if (call.action === 'update-progress') return Promise.resolve(jsonResponse({ ok: true, active: true, job: { id: 1, action: 'update-everything', channel: 'beta', phase: 'downloading', receivedBytes: 1024, totalBytes: 2048, startedAt: 1, cancelRequested: false, canCancel: true } }));
    if (call.action === 'update-everything') return updateDeferred.promise;
    if (call.action === 'cancel-update') return Promise.resolve(jsonResponse({ ok: true, cancelling: true }));
    return Promise.resolve(jsonResponse({ ok: false, code: 'invalid-action', message: 'Unknown action.' }, 400));
  });
  const restoreGlobals = withGlobals(rt);
  try {
    rt.mount(registeredComponent, { t: tFor('en') });
    await flush(rt);
    click(buttonByText(rt.rootTree, 'Update to 1.5.0.1427b'));
    await flush(rt);
    click(buttonByText(rt.rootTree, 'Confirm update'));
    await flush(rt);
    const progress = allNodes(rt.rootTree, (node) => String(node.props.className || '').includes('everything-ui-progress'))[0];
    assert.match(textOf(progress), /Downloading… 1\.0 KB \/ 2\.0 KB/);
    const cancel = buttonByText(rt.rootTree, 'Cancel update');
    assert.ok(cancel);
    click(cancel);
    await flush(rt);
    assert.ok(actionCalls.some((call) => call.action === 'cancel-update'));
    updateDeferred.resolve(jsonResponse({ ok: false, code: 'cancelled', message: 'The update was cancelled.' }));
    await flush(rt);
    const title = allNodes(rt.rootTree, (node) => node.type === 'p' && String(node.props.className || '').includes('everything-ui-result-title'))[0];
    assert.equal(textOf(title), 'The update was cancelled.');
    assert.equal(buttonByText(rt.rootTree, 'Cancel update'), null);
  } finally {
    rt.unmount();
    restoreGlobals();
  }
});

test('switching from beta to stable sends allowDowngrade and uses switch wording', async () => {
  const actionCalls = [];
  const runningStatus = { ...missingStatus, installed: true, running: true, exePath: 'C:\\Program Files\\Everything\\Everything.exe', everythingVersion: '1.5.0.1427b', esVersion: '1.1.1.40', esSource: 'managed' };
  const updates = makeUpdateInfo('1.5.0.1427b', '1.1.1.40', 'managed');
  updates.everything.stable = { ...updates.everything.stable, updateAvailable: false, currentNewer: true };
  updates.everything.beta = { ...updates.everything.beta, updateAvailable: false, currentNewer: false };
  const rt = createRuntime((call) => {
    const payload = JSON.parse(call.init.body);
    actionCalls.push(payload);
    if (call.action === 'status') return Promise.resolve(jsonResponse(runningStatus));
    if (call.action === 'updates') return Promise.resolve(jsonResponse(updates));
    if (call.action === 'update-everything') {
      return Promise.resolve(jsonResponse({ ok: true, launched: true, downgraded: true, method: 'installer', version: '1.4.1.1032', channel: 'stable', path: 'C:\\Downloads\\Everything\\Updates\\Everything-1.4.1.1032.x64-Setup.exe', status: runningStatus }));
    }
    return Promise.resolve(jsonResponse({ ok: false, code: 'invalid-action', message: 'Unknown action.' }, 400));
  });
  const restoreGlobals = withGlobals(rt);
  try {
    rt.mount(registeredComponent, { t: tFor('en') });
    await flush(rt);
    const switchButton = buttonByText(rt.rootTree, 'Switch to 1.4.1.1032');
    assert.ok(switchButton);
    click(switchButton);
    await flush(rt);
    const region = allNodes(rt.rootTree, (node) => node.type === 'div' && node.props.role === 'region')[0];
    assert.match(textOf(region), /reinstalls an older version/);
    assert.ok(buttonByText(rt.rootTree, 'Switch version'));
    click(buttonByText(rt.rootTree, 'Switch version'));
    await flush(rt);
    const sent = actionCalls.find((call) => call.action === 'update-everything');
    assert.equal(sent.channel, 'stable');
    assert.equal(sent.allowDowngrade, true);
    const title = allNodes(rt.rootTree, (node) => node.type === 'p' && String(node.props.className || '').includes('everything-ui-result-title'))[0];
    assert.equal(textOf(title), 'Everything was switched to 1.4.1.1032.');
  } finally {
    rt.unmount();
    restoreGlobals();
  }
});

test('plugin row shows a newer release with a release link', async () => {
  const runningStatus = { ...missingStatus, installed: true, running: true, exePath: 'C:\\Program Files\\Everything\\Everything.exe', everythingVersion: '1.5.0.1427b', esVersion: '1.1.1.40', esSource: 'managed' };
  const updates = makeUpdateInfo('1.5.0.1427b', '1.1.1.40', 'managed');
  updates.plugin = { currentVersion: '1.7.0', latestVersion: '1.8.0', updateAvailable: true, releaseUrl: 'https://github.com/XueyuanPang-Google/dsh-everything-mcp/releases/tag/v1.8.0', error: null };
  const rt = createRuntime((call) => {
    if (call.action === 'status') return Promise.resolve(jsonResponse(runningStatus));
    if (call.action === 'updates') return Promise.resolve(jsonResponse(updates));
    return Promise.resolve(jsonResponse({ ok: false, code: 'invalid-action', message: 'Unknown action.' }, 400));
  });
  const restoreGlobals = withGlobals(rt);
  try {
    rt.mount(registeredComponent, { t: tFor('en') });
    await flush(rt);
    const tree = rt.rootTree;
    const updatesNode = allNodes(tree, (node) => String(node.props.className || '').includes('everything-ui-updates'))[0];
    assert.match(textOf(updatesNode), /PluginCurrent: 1\.7\.0Latest: 1\.8\.0Version 1\.8\.0 is available/);
    assert.match(textOf(updatesNode), /reinstall it from the Plugins page/);
    const link = allNodes(updatesNode, (node) => node.type === 'a' && textOf(node) === 'Open release')[0];
    assert.ok(link);
    assert.equal(link.props.href, 'https://github.com/XueyuanPang-Google/dsh-everything-mcp/releases/tag/v1.8.0');
  } finally {
    rt.unmount();
    restoreGlobals();
  }
});
