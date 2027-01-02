/** Shared Windows system-tool and process-tree helpers for the Host bridge and the MCP server. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

/** Absolute path of a Windows system tool; never resolved through a relative PATH or cwd. */
export function systemTool(name, env = process.env, exists = existsSync) {
  const root = typeof env.SystemRoot === 'string' ? env.SystemRoot.trim() : '';
  if (root === '' || !path.win32.isAbsolute(root)) return null;
  const candidate = path.win32.join(root, 'System32', name);
  return exists(candidate) ? candidate : null;
}

/** Kill the direct child and its descendants (taskkill /T on Windows), then fall back to child.kill(). */
export function terminateProcessTree(child) {
  if (!child || !child.pid) return;
  if (process.platform === 'win32') {
    const taskkill = systemTool('taskkill.exe');
    if (taskkill) {
      try {
        const killer = spawn(taskkill, ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        killer.on('error', () => {});
        killer.unref();
      } catch { /* fall back to child.kill below */ }
    }
  }
  try { child.kill(); } catch { /* already gone */ }
}
