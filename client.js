window.__ModuleLoader__.load({
  id: '@local/everything-mcp',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useRef, useState } = React;
    const NS = 'everythingUi';
    const PACKAGE_NAME = '@local/everything-mcp';
    const ACTION_URL = '/everything-mcp/actions';
    const WEBSITE_URL = 'https://www.voidtools.com/';
    const DOWNLOAD_URL = 'https://www.voidtools.com/downloads/';

    const dict = {
      zh: {
        settingsNav: 'Everything 搜索',
        settingsTitle: 'Everything 搜索',
        settingsDesc: '管理 Everything 的安装与运行状态。搜索工具通过本机 Everything 索引查找文件。',
        panelTitle: 'Everything 环境',
        panelDesc: '搜索工具依赖本机的 Everything。安装并运行后即可检索全部已索引磁盘的文件名。',
        checking: '正在检测 Everything…',
        checkFailed: '检测失败',
        retry: '重试',
        recheck: '重新检测',
        runningTitle: 'Everything 运行中',
        runningDesc: '索引已就绪，可以直接使用 mcp__everything__search 搜索文件。',
        stoppedTitle: 'Everything 已安装，但未运行',
        stoppedDesc: '启动 Everything 后即可搜索。',
        missingTitle: '未检测到 Everything',
        missingDesc: '还没安装 Everything，或它不在标准目录。可以一键安装，或前往官网下载页。',
        missingCustom: '如果已安装在自定义目录，请设置环境变量 EVERYTHING_EXE_PATH 后重新检测。',
        unsupportedTitle: '当前系统不是 Windows',
        unsupportedDesc: 'Everything 插件仅支持 Windows 10 / 11。',
        install: '一键安装 Everything',
        installing: '正在通过 winget 安装，可能出现 UAC 提示…',
        installConfirm: '将通过 winget 从官方源安装 voidtools.Everything，过程中可能出现 Windows UAC 权限提示。是否继续？',
        confirmInstall: '确认安装',
        cancel: '取消',
        downloadInstaller: '一键下载安装包',
        downloading: '正在下载安装包…',
        downloadNote: '安装包会下载到“下载\\Everything”文件夹',
        start: '启动 Everything',
        starting: '正在启动 Everything…',
        openWebsite: '打开官网',
        openDownload: '官网下载页',
        installDone: 'Everything 安装完成。',
        alreadyInstalled: 'Everything 已经安装。',
        downloadDone: '安装包下载完成。',
        startDone: '已启动 Everything。',
        operationFailed: '操作失败。',
        wingetMissing: '未找到 winget，请使用官网下载页。',
        wingetFailed: 'winget 操作失败，请展开日志查看原因或改用官网下载页。',
        busy: '另一个 Everything 操作正在进行，请稍候。',
        startFailed: 'Everything 已启动，但暂时还检测不到它的索引，请稍后重新检测。',
        localOnly: '安装、下载和启动只能在运行 DSH 的本机上进行。',
        downloadFiles: '已下载文件',
        downloadDir: '下载目录',
        showLog: '查看 winget 输出',
        activationTitle: '下一步：让 Everything 就绪',
        dismiss: '关闭',
        openDetails: '查看插件详情',
        elementReady: '已就绪'
      },
      en: {
        settingsNav: 'Everything search',
        settingsTitle: 'Everything search',
        settingsDesc: 'Manage the installation and status of Everything. Search tools use the local Everything index.',
        panelTitle: 'Everything environment',
        panelDesc: 'Search tools rely on the local Everything app. Install and start it to search filenames on every indexed drive.',
        checking: 'Checking Everything…',
        checkFailed: 'Check failed',
        retry: 'Retry',
        recheck: 'Check again',
        runningTitle: 'Everything is running',
        runningDesc: 'The index is ready. Use mcp__everything__search to find files.',
        stoppedTitle: 'Everything is installed but not running',
        stoppedDesc: 'Start Everything to enable searching.',
        missingTitle: 'Everything was not found',
        missingDesc: 'Install Everything or download it from the official download page.',
        missingCustom: 'Installed in a custom folder? Set EVERYTHING_EXE_PATH, then check again.',
        unsupportedTitle: 'This system is not Windows',
        unsupportedDesc: 'The Everything plugin only supports Windows 10 / 11.',
        install: 'Install Everything',
        installing: 'Installing through winget. A UAC prompt may appear…',
        installConfirm: 'This installs voidtools.Everything from the official winget source. Windows may show a UAC prompt. Continue?',
        confirmInstall: 'Confirm install',
        cancel: 'Cancel',
        downloadInstaller: 'Download installer',
        downloading: 'Downloading the installer…',
        downloadNote: 'The installer is saved under Downloads\\Everything',
        start: 'Start Everything',
        starting: 'Starting Everything…',
        openWebsite: 'Official website',
        openDownload: 'Official download page',
        installDone: 'Everything installation finished.',
        alreadyInstalled: 'Everything is already installed.',
        downloadDone: 'The installer has been downloaded.',
        startDone: 'Everything was started.',
        operationFailed: 'The operation failed.',
        wingetMissing: 'winget was not found. Use the official download page instead.',
        wingetFailed: 'winget failed. Expand the log for details or use the official download page.',
        busy: 'Another Everything operation is still running.',
        startFailed: 'Everything was launched, but its index is not reachable yet. Check again in a moment.',
        localOnly: 'Install, download and start actions are only available on the machine running DSH.',
        downloadFiles: 'Downloaded files',
        downloadDir: 'Download directory',
        showLog: 'Show winget output',
        activationTitle: 'Next step: get Everything ready',
        dismiss: 'Dismiss',
        openDetails: 'Open plugin details',
        elementReady: 'Ready'
      }
    };

    const STYLE = `
.everything-ui-page { display: flex; flex-direction: column; gap: 18px; padding: 4px 0 24px; max-width: 860px; color: var(--dsw-alias-label-primary); }
.everything-ui-page-head { display: flex; align-items: center; gap: 12px; }
.everything-ui-page-title { margin: 0; font-size: 20px; font-weight: 650; letter-spacing: -0.01em; }
.everything-ui-page-sub { margin: 4px 0 0; font-size: 13px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }
.everything-ui-section { margin-top: 18px; }
.everything-ui-card { border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; background: var(--dsw-alias-bg-layer-1); padding: 18px 20px; display: flex; flex-direction: column; gap: 14px; color: var(--dsw-alias-label-primary); font-size: 13px; }
.everything-ui-head { display: flex; align-items: flex-start; gap: 12px; }
.everything-ui-title { font-size: 15px; font-weight: 600; line-height: 1.4; }
.everything-ui-sub { margin-top: 3px; font-size: 12.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.everything-ui-statusblock { display: flex; flex-direction: column; gap: 6px; border-top: 1px solid var(--dsw-alias-border-l1); padding-top: 12px; }
.everything-ui-statusline { display: flex; align-items: center; gap: 8px; min-height: 20px; }
.everything-ui-status-title { font-size: 14px; font-weight: 600; }
.everything-ui-dot { width: 8px; height: 8px; border-radius: 50%; flex: 0 0 auto; background: var(--dsw-alias-state-idle-primary); }
.everything-ui-dot-ok { background: var(--dsw-alias-state-success-primary); }
.everything-ui-dot-warn { background: var(--dsw-alias-state-warn-primary); }
.everything-ui-dot-error { background: var(--dsw-alias-state-error-primary); }
.everything-ui-spinner { width: 12px; height: 12px; border-radius: 50%; border: 2px solid var(--dsw-alias-border-l2); border-top-color: var(--dsw-alias-brand-primary); animation: everything-ui-spin .8s linear infinite; flex: 0 0 auto; }
@keyframes everything-ui-spin { to { transform: rotate(360deg); } }
.everything-ui-desc { font-size: 12.5px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }
.everything-ui-meta { display: flex; flex-wrap: wrap; gap: 6px 10px; font: 11.5px/1.5 Consolas, SFMono-Regular, Menlo, monospace; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.everything-ui-meta-chip { border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); border-radius: 6px; padding: 2px 7px; }
.everything-ui-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.everything-ui-btn { appearance: none; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 6px 12px; font: inherit; font-size: 12.5px; font-weight: 500; line-height: 1.45; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 30px; box-sizing: border-box; }
.everything-ui-btn:hover:not(:disabled) { border-color: var(--dsw-alias-brand-primary); }
.everything-ui-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.everything-ui-btn:disabled { opacity: .55; cursor: default; }
.everything-ui-btn-primary { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, var(--dsw-alias-bg-layer-2)); font-weight: 600; }
.everything-ui-confirm { border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
.everything-ui-confirm-text { font-size: 12.5px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }
.everything-ui-result { border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; background: var(--dsw-alias-bg-layer-2); font-size: 12.5px; line-height: 1.55; }
.everything-ui-result-ok { border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 45%, var(--dsw-alias-border-l1)); }
.everything-ui-result-err { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 45%, var(--dsw-alias-border-l1)); }
.everything-ui-result-title { font-weight: 600; }
.everything-ui-details summary { cursor: pointer; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.everything-ui-pre { margin: 8px 0 0; padding: 10px; border-radius: 8px; background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); max-height: 180px; overflow: auto; font: 11.5px/1.5 Consolas, SFMono-Regular, Menlo, monospace; white-space: pre-wrap; word-break: break-word; color: var(--dsw-alias-label-secondary); }
.everything-ui-note { font-size: 12px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.everything-ui-activation { margin: 12px 0; display: flex; flex-direction: column; gap: 8px; }
.everything-ui-activation-head { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.everything-ui-activation-actions { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
@media (max-width: 520px) { .everything-ui-card { padding: 14px 16px; } .everything-ui-btn { width: auto; } }
`;

    function Mark({ size = 28 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 128 128', 'aria-hidden': true,
        style: { flex: '0 0 auto', borderRadius: Math.round(size * 0.23), display: 'block' }
      },
        h('defs', null,
          h('linearGradient', { id: 'everythingUiMark', x1: '14', y1: '6', x2: '114', y2: '122', gradientUnits: 'userSpaceOnUse' },
            h('stop', { offset: '0', stopColor: '#2563eb' }),
            h('stop', { offset: '0.48', stopColor: '#0ea5e9' }),
            h('stop', { offset: '1', stopColor: '#0d9488' })
          )
        ),
        h('rect', { x: 2, y: 2, width: 124, height: 124, rx: 30, fill: 'url(#everythingUiMark)' }),
        h('g', { fill: '#ffffff' },
          h('rect', { x: 24, y: 29, width: 43, height: 8, rx: 4 }),
          h('rect', { x: 24, y: 43, width: 33, height: 8, rx: 4, opacity: 0.9 }),
          h('rect', { x: 24, y: 57, width: 21, height: 8, rx: 4, opacity: 0.82 })
        ),
        h('circle', { cx: 78, cy: 75, r: 21, fill: '#ffffff', fillOpacity: 0.13, stroke: '#ffffff', strokeWidth: 8.5 }),
        h('path', { d: 'M92 90 L105 103', fill: 'none', stroke: '#ffffff', strokeWidth: 10.5, strokeLinecap: 'round' })
      );
    }

    async function callAction(action) {
      let response;
      try {
        response = await fetch(ACTION_URL, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action })
        });
      } catch (error) {
        throw new Error(error && error.message ? error.message : 'Network error');
      }
      let data = null;
      try { data = await response.json(); } catch (_) { /* non-JSON error body */ }
      if (!response.ok) {
        const message = data && typeof data.message === 'string' ? data.message : 'HTTP ' + response.status;
        const error = new Error(message);
        error.code = data && typeof data.code === 'string' ? data.code : undefined;
        throw error;
      }
      if (!data || typeof data !== 'object') throw new Error('Empty response from the Everything helper.');
      return data;
    }

    function formatBytes(size) {
      if (!Number.isFinite(size)) return '';
      if (size < 1024) return size + ' B';
      const units = ['KB', 'MB', 'GB'];
      let value = size / 1024;
      let unit = 0;
      while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
      return (value >= 10 ? value.toFixed(0) : value.toFixed(1)) + ' ' + units[unit];
    }

    function errorMessage(error) {
      return error && error.message ? error.message : String(error);
    }

    function useEverything() {
      const [status, setStatus] = useState(null);
      const [loading, setLoading] = useState(true);
      const [error, setError] = useState(null);
      const [pending, setPending] = useState(null);
      const [result, setResult] = useState(null);
      const alive = useRef(true);

      useEffect(() => {
        alive.current = true;
        return () => { alive.current = false; };
      }, []);

      const refresh = useCallback(async () => {
        if (!alive.current) return;
        setLoading(true);
        setError(null);
        try {
          const next = await callAction('status');
          if (alive.current) setStatus(next);
        } catch (caught) {
          if (alive.current) setError(caught);
        } finally {
          if (alive.current) setLoading(false);
        }
      }, []);

      useEffect(() => { void refresh(); }, [refresh]);

      const run = useCallback(async (action) => {
        if (!alive.current) return;
        setPending(action);
        setResult(null);
        setError(null);
        try {
          const answer = await callAction(action);
          if (!alive.current) return;
          setResult({ ...answer, action });
          if (answer && answer.status && typeof answer.status === 'object') {
            setStatus(answer.status);
            setLoading(false);
          } else {
            await refresh();
          }
        } catch (caught) {
          if (alive.current) setError(caught);
        } finally {
          if (alive.current) setPending(null);
        }
      }, [refresh]);

      return { status, loading, error, pending, result, refresh, run };
    }

    function describeResult(t, result) {
      if (!result) return '';
      if (result.ok) {
        if (result.action === 'install') return result.alreadyInstalled ? t('alreadyInstalled') : t('installDone');
        if (result.action === 'download') return t('downloadDone');
        if (result.action === 'start') return t('startDone');
        return t('elementReady');
      }
      switch (result.code) {
        case 'winget-missing': return t('wingetMissing');
        case 'winget-failed': return t('wingetFailed');
        case 'busy': return t('busy');
        case 'start-failed': return t('startFailed');
        case 'local-only': return t('localOnly');
        default: return t('operationFailed') + (result.message ? ' ' + result.message : '');
      }
    }

    function describeError(t, error) {
      if (!error) return '';
      switch (error.code) {
        case 'local-only': return t('localOnly');
        case 'busy': return t('busy');
        default: return errorMessage(error);
      }
    }

    function EverythingCard({ t, controller }) {
      const { status, loading, error, pending, result, refresh, run } = controller;
      const [confirming, setConfirming] = useState(null);
      const busy = pending !== null;
      let tone = 'idle';
      let title = t('checking');
      let desc = '';
      if (status) {
        if (status.platform !== 'win32') {
          tone = 'idle'; title = t('unsupportedTitle'); desc = t('unsupportedDesc');
        } else if (status.running) {
          tone = 'ok'; title = t('runningTitle'); desc = t('runningDesc');
        } else if (status.installed) {
          tone = 'warn'; title = t('stoppedTitle'); desc = t('stoppedDesc');
        } else {
          tone = 'error'; title = t('missingTitle'); desc = t('missingDesc');
        }
      } else if (error) {
        tone = 'error'; title = t('checkFailed'); desc = '';
      }

      const meta = [];
      if (status) {
        if (status.everythingVersion) meta.push('Everything ' + status.everythingVersion);
        if (status.esVersion) meta.push('es.exe ' + status.esVersion);
        if (status.exePath) meta.push(status.exePath);
        else if (status.installed) meta.push(t('missingCustom'));
      }

      const actions = [];
      const linkButton = (href, label, primary) => h('a', {
        key: label, className: 'everything-ui-btn' + (primary ? ' everything-ui-btn-primary' : ''),
        href, target: '_blank', rel: 'noopener noreferrer'
      }, label);
      const refreshButton = (primary) => h('button', {
        key: 'refresh', type: 'button',
        className: 'everything-ui-btn' + (primary ? ' everything-ui-btn-primary' : ''),
        disabled: busy || loading, onClick: () => { void refresh(); }
      }, loading ? t('checking') : t('recheck'));
      const installButton = () => h('button', {
        key: 'install', type: 'button', className: 'everything-ui-btn everything-ui-btn-primary',
        disabled: busy, onClick: () => setConfirming(confirming === 'install' ? null : 'install')
      }, pending === 'install' ? t('installing') : t('install'));
      const downloadButton = () => h('button', {
        key: 'download', type: 'button', className: 'everything-ui-btn',
        disabled: busy, onClick: () => { void run('download'); }
      }, pending === 'download' ? t('downloading') : t('downloadInstaller'));
      const startButton = () => h('button', {
        key: 'start', type: 'button', className: 'everything-ui-btn everything-ui-btn-primary',
        disabled: busy, onClick: () => { void run('start'); }
      }, pending === 'start' ? t('starting') : t('start'));

      const website = (status && status.websiteUrl) || WEBSITE_URL;
      const downloadPage = (status && status.downloadUrl) || DOWNLOAD_URL;
      let downloadIsPrimary = false;

      if (!status) {
        actions.push(refreshButton(true));
      } else if (status.platform !== 'win32') {
        actions.push(refreshButton(false));
      } else if (status.running) {
        actions.push(refreshButton(false));
      } else if (status.installed) {
        actions.push(startButton());
        actions.push(refreshButton(false));
      } else if (status.wingetAvailable) {
        actions.push(installButton());
        actions.push(downloadButton());
        actions.push(refreshButton(false));
      } else {
        downloadIsPrimary = true;
        actions.push(linkButton(downloadPage, t('openDownload'), true));
        actions.push(refreshButton(false));
      }

      if (status && status.platform === 'win32') {
        actions.push(linkButton(website, t('openWebsite'), false));
        if (!downloadIsPrimary) actions.push(linkButton(downloadPage, t('openDownload'), false));
      }

      let resultNode = null;
      if (result) {
        const ok = result.ok === true;
        const parts = [
          h('div', { key: 'title', className: 'everything-ui-result-title' }, describeResult(t, result))
        ];
        if (result.downloadDir) parts.push(h('div', { key: 'dir', className: 'everything-ui-meta' }, t('downloadDir') + ': ' + result.downloadDir));
        if (Array.isArray(result.files) && result.files.length > 0) {
          parts.push(h('div', { key: 'files', className: 'everything-ui-meta' }, t('downloadFiles') + ': ' + result.files.map((file) => file.name + (file.size != null ? ' (' + formatBytes(file.size) + ')' : '')).join(', ')));
        }
        if (result.output) {
          parts.push(h('details', { key: 'log', className: 'everything-ui-details' },
            h('summary', null, t('showLog')),
            h('pre', { className: 'everything-ui-pre' }, result.output)
          ));
        }
        resultNode = h('div', { className: 'everything-ui-result ' + (ok ? 'everything-ui-result-ok' : 'everything-ui-result-err'), role: 'status' }, parts);
      }

      const errorNode = error
        ? h('div', { className: 'everything-ui-result everything-ui-result-err', role: 'alert' }, describeError(t, error))
        : null;

      const notes = [];
      if (status && status.platform === 'win32' && !status.installed && !status.wingetAvailable) notes.push(t('wingetMissing'));
      if (status && status.platform === 'win32' && status.wingetAvailable) notes.push(t('downloadNote'));
      if (status && status.platform === 'win32' && status.installed && !status.exePath) notes.push(t('missingCustom'));

      return h('div', { className: 'everything-ui-card' },
        h('div', { className: 'everything-ui-head' },
          h(Mark, { size: 30 }),
          h('div', null,
            h('div', { className: 'everything-ui-title' }, t('panelTitle')),
            h('div', { className: 'everything-ui-sub' }, t('panelDesc'))
          )
        ),
        h('div', { className: 'everything-ui-statusblock' },
          h('div', { className: 'everything-ui-statusline' },
            loading && !status
              ? h('span', { className: 'everything-ui-spinner' })
              : h('span', { className: 'everything-ui-dot everything-ui-dot-' + tone }),
            h('span', { className: 'everything-ui-status-title' }, loading && !status ? t('checking') : title)
          ),
          desc ? h('div', { className: 'everything-ui-desc' }, desc) : null,
          meta.length > 0
            ? h('div', { className: 'everything-ui-meta' }, meta.map((item, index) => h('span', { key: index, className: 'everything-ui-meta-chip' }, item)))
            : null
        ),
        confirming === 'install' && status && !status.installed
          ? h('div', { className: 'everything-ui-confirm' },
              h('div', { className: 'everything-ui-confirm-text' }, t('installConfirm')),
              h('div', { className: 'everything-ui-actions' },
                h('button', {
                  type: 'button', className: 'everything-ui-btn everything-ui-btn-primary', disabled: busy,
                  onClick: () => { setConfirming(null); void run('install'); }
                }, t('confirmInstall')),
                h('button', {
                  type: 'button', className: 'everything-ui-btn', disabled: busy,
                  onClick: () => setConfirming(null)
                }, t('cancel'))
              )
            )
          : null,
        actions.length > 0 ? h('div', { className: 'everything-ui-actions' }, actions) : null,
        notes.length > 0
          ? h('div', { className: 'everything-ui-note' }, notes.join(' '))
          : null,
        resultNode,
        errorNode
      );
    }

    function CardWithHook({ t }) {
      const controller = useEverything();
      return h(EverythingCard, { t, controller });
    }

    function PluginDetailSection({ t, subject }) {
      if (!subject || subject.kind !== 'bundle' || !subject.pkg || subject.pkg.name !== PACKAGE_NAME) return null;
      return h(React.Fragment, null,
        h('style', null, STYLE),
        h('section', { className: 'everything-ui-section' }, h(CardWithHook, { t }))
      );
    }

    function SettingsPage({ t }) {
      return h(React.Fragment, null,
        h('style', null, STYLE),
        h('div', { className: 'everything-ui-page' },
          h('div', { className: 'everything-ui-page-head' },
            h(Mark, { size: 34 }),
            h('div', null,
              h('h2', { className: 'everything-ui-page-title' }, t('settingsTitle')),
              h('p', { className: 'everything-ui-page-sub' }, t('settingsDesc'))
            )
          ),
          h(CardWithHook, { t })
        )
      );
    }

    function ActivationPrompt({ t, onDismiss, onOpenDetails }) {
      const controller = useEverything();
      if (controller.status && controller.status.running) return null;
      return h(React.Fragment, null,
        h('style', null, STYLE),
        h('div', { className: 'everything-ui-activation' },
          h('div', { className: 'everything-ui-activation-head' }, t('activationTitle')),
          h(EverythingCard, { t, controller }),
          h('div', { className: 'everything-ui-activation-actions' },
            typeof onOpenDetails === 'function'
              ? h('button', { type: 'button', className: 'everything-ui-btn', onClick: onOpenDetails }, t('openDetails'))
              : null,
            typeof onDismiss === 'function'
              ? h('button', { type: 'button', className: 'everything-ui-btn', onClick: onDismiss }, t('dismiss'))
              : null
          )
        )
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, dict), 'everything-ui: locale');
        ctx.slots.inject('plugins.detail.section', () => ctx.slots.register({
          name: 'plugins.detail.section', id: 'everything-environment', order: 20, locale: NS
        }, PluginDetailSection));
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: 'everything-search', order: 35,
          label: () => ctx.locale.bind(NS)('settingsNav'), locale: NS
        }, SettingsPage));
        ctx.slots.inject('plugins.bundle.activation', () => ctx.slots.register({
          name: 'plugins.bundle.activation', key: PACKAGE_NAME, locale: NS
        }, ActivationPrompt));
      }
    };
  }
});
