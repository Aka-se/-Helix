import { BlueprintFileRef, BlueprintFileRole, Project } from '../types';
import protocolMarkdown from '../../docs/NANOFILE_BRIDGE_PROTOCOL.md?raw';

export const NANOFILE_BRIDGE_STORAGE_KEY = 'helix_nanofile_bridge_v1';
export const DEFAULT_NANOFILE_BRIDGE_URL = 'http://127.0.0.1:47821';

export interface NanoFileBridgeConfig {
  baseUrl: string;
}

export interface NanoFileHealthInfo {
  ok: boolean;
  app?: string;
  protocolVersion?: string;
  appVersion?: string;
  lanTransferUrl?: string;
  deviceName?: string;
}

export interface NanoFileRemoteItem {
  id: string;
  name: string;
  role: BlueprintFileRole;
  version?: string;
  changed?: boolean;
  note?: string;
  relativePath?: string;
  updatedAt?: string;
  sizeBytes?: number;
  canUseAsBlueprint?: boolean;
}

const VALID_ROLES: Set<string> = new Set(['drawing', 'model', 'render', 'other']);

export function getNanoFileBridgeConfig(): NanoFileBridgeConfig {
  try {
    const raw = localStorage.getItem(NANOFILE_BRIDGE_STORAGE_KEY);
    if (!raw) return { baseUrl: DEFAULT_NANOFILE_BRIDGE_URL };
    const parsed = JSON.parse(raw) as Partial<NanoFileBridgeConfig>;
    const normalized = normalizeBridgeUrl(parsed.baseUrl || DEFAULT_NANOFILE_BRIDGE_URL);
    return { baseUrl: normalized };
  } catch {
    return { baseUrl: DEFAULT_NANOFILE_BRIDGE_URL };
  }
}

export function saveNanoFileBridgeConfig(config: NanoFileBridgeConfig): NanoFileBridgeConfig {
  const normalized: NanoFileBridgeConfig = {
    baseUrl: normalizeBridgeUrl(config.baseUrl),
  };
  try {
    localStorage.setItem(NANOFILE_BRIDGE_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota errors
  }
  return normalized;
}

function isAllowedBridgeHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === '127.0.0.1' || host === 'localhost' || host === '[::1]' || host === '::1') {
    return true;
  }
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  const m172 = /^172\.(\d{1,2})\.\d{1,3}\.\d{1,3}$/.exec(host);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function normalizeBridgeUrl(input: string): string {
  const trimmed = (input || '').trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_NANOFILE_BRIDGE_URL;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      !isAllowedBridgeHost(parsed.hostname)
    ) {
      return DEFAULT_NANOFILE_BRIDGE_URL;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_NANOFILE_BRIDGE_URL;
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 2600
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function checkNanoFileHealth(
  customBaseUrl?: string
): Promise<NanoFileHealthInfo> {
  const baseUrl = normalizeBridgeUrl(customBaseUrl ?? getNanoFileBridgeConfig().baseUrl);
  try {
    const res = await fetchWithTimeout(`${baseUrl}/api/helix/health`, {
      method: 'GET',
      mode: 'cors',
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as Partial<NanoFileHealthInfo>;
    return {
      ok: Boolean(data.ok),
      app: data.app,
      protocolVersion: data.protocolVersion,
      appVersion: data.appVersion,
      lanTransferUrl: data.lanTransferUrl,
      deviceName: data.deviceName,
    };
  } catch {
    return { ok: false };
  }
}

export async function fetchProjectFilesFromNanoFile(
  project: Pick<Project, 'code' | 'name'>,
  customBaseUrl?: string
): Promise<{ ok: true; files: BlueprintFileRef[]; folderPath?: string } | { ok: false; error: string }> {
  const baseUrl = normalizeBridgeUrl(customBaseUrl ?? getNanoFileBridgeConfig().baseUrl);
  const code = encodeURIComponent(project.code || '00');
  const name = encodeURIComponent(project.name || '');
  try {
    const res = await fetchWithTimeout(
      `${baseUrl}/api/helix/projects/${code}/files?projectName=${name}`,
      { method: 'GET', mode: 'cors' },
      3500
    );
    if (!res.ok) {
      return { ok: false, error: `清匣返回状态 ${res.status}` };
    }
    const payload = (await res.json()) as {
      ok?: boolean;
      folderPath?: string;
      files?: NanoFileRemoteItem[];
    };
    if (!payload.ok || !Array.isArray(payload.files)) {
      return { ok: false, error: '清匣返回的文件列表格式不匹配协议' };
    }
    const normalizedFiles: BlueprintFileRef[] = payload.files
      .filter((item) => item && typeof item.name === 'string' && item.name.trim())
      .slice(0, 40)
      .map((item, idx) => {
        const cleanId =
          typeof item.id === 'string'
            ? item.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64)
            : '';
        return {
          id: cleanId || `nf_${idx}_${Date.now().toString(36)}`,
          name: item.name.trim().slice(0, 120),
          role: VALID_ROLES.has(item.role) ? item.role : 'other',
          ...(item.version ? { version: String(item.version).slice(0, 24) } : {}),
          changed: Boolean(item.changed),
          ...(item.note ? { note: String(item.note).slice(0, 160) } : {}),
        };
      });
    return {
      ok: true,
      files: normalizedFiles,
      folderPath: payload.folderPath,
    };
  } catch {
    return {
      ok: false,
      error: '未检测到本地清匣服务（请确认清匣已开启 Helix 桥接）',
    };
  }
}

/**
 * Merge files pulled from NanoFile into existing project.fileRefs, preserving local IDs when matched by name
 * so existing blueprint annotation links remain intact.
 */
export function mergeNanoFileRefs(
  existing: BlueprintFileRef[],
  incoming: BlueprintFileRef[]
): { merged: BlueprintFileRef[]; addedCount: number; changedCount: number } {
  const byId = new Map<string, BlueprintFileRef>();
  const byNameLower = new Map<string, BlueprintFileRef>();
  existing.forEach((f) => {
    byId.set(f.id, f);
    byNameLower.set(f.name.toLowerCase(), f);
  });

  const nextList = [...existing];
  let addedCount = 0;
  let changedCount = 0;

  for (const remote of incoming) {
    const matched = byId.get(remote.id) ?? byNameLower.get(remote.name.toLowerCase());
    if (matched) {
      const idx = nextList.findIndex((item) => item.id === matched.id);
      if (idx >= 0) {
        nextList[idx] = {
          ...matched,
          name: remote.name,
          role: remote.role,
          version: remote.version ?? matched.version,
          changed: remote.changed ?? matched.changed,
          note: remote.note ?? matched.note,
        };
      }
      if (remote.changed) changedCount += 1;
    } else if (nextList.length < 40) {
      nextList.push(remote);
      addedCount += 1;
      if (remote.changed) changedCount += 1;
    }
  }

  return { merged: nextList, addedCount, changedCount };
}

export async function revealFileInNanoFile(
  project: Pick<Project, 'code' | 'name'>,
  fileRef: BlueprintFileRef,
  action: 'reveal' | 'open' = 'reveal',
  customBaseUrl?: string
): Promise<{ ok: boolean; fallbackCopied?: boolean; message: string }> {
  const baseUrl = normalizeBridgeUrl(customBaseUrl ?? getNanoFileBridgeConfig().baseUrl);
  try {
    const res = await fetchWithTimeout(`${baseUrl}/api/helix/reveal`, {
      method: 'POST',
      mode: 'cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectCode: project.code,
        projectName: project.name,
        fileId: fileRef.id,
        fileName: fileRef.name,
        role: fileRef.role,
        action,
      }),
    });
    if (res.ok) {
      return {
        ok: true,
        message: `已在清匣中定位「${fileRef.name}」`,
      };
    }
    if (res.status === 404) {
      try {
        await navigator.clipboard?.writeText(fileRef.name);
      } catch {
        // Ignore clipboard failure
      }
      return {
        ok: false,
        fallbackCopied: true,
        message: `清匣在线，但未在受管工作区找到「${fileRef.name}」（已复制文件名）`,
      };
    }
    if (res.status === 403) {
      return {
        ok: false,
        message: `清匣拒绝访问受管工作区外的路径「${fileRef.name}」`,
      };
    }
  } catch {
    // Fall through to clipboard fallback when NanoFile bridge is offline
  }

  // Graceful offline fallback: copy file name for instant paste in NanoFile search
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(fileRef.name);
      return {
        ok: false,
        fallbackCopied: true,
        message: `清匣桥接未启动，已复制文件名「${fileRef.name}」供检索`,
      };
    }
  } catch {
    // Ignore clipboard failure
  }

  return {
    ok: false,
    message: `清匣桥接未启动（默认 ${baseUrl}），请在设置中查看对接协议`,
  };
}

export async function ackFileChangeInNanoFile(
  project: Pick<Project, 'code'>,
  fileRef: BlueprintFileRef,
  customBaseUrl?: string
): Promise<void> {
  const baseUrl = normalizeBridgeUrl(customBaseUrl ?? getNanoFileBridgeConfig().baseUrl);
  try {
    await fetchWithTimeout(
      `${baseUrl}/api/helix/ack-change`,
      {
        method: 'POST',
        mode: 'cors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectCode: project.code,
          fileId: fileRef.id,
          fileName: fileRef.name,
        }),
      },
      1800
    );
  } catch {
    // Best-effort sync only
  }
}

export async function pullBlueprintFileFromNanoFile(
  project: Pick<Project, 'code' | 'name'>,
  fileRef: BlueprintFileRef,
  customBaseUrl?: string
): Promise<File | null> {
  const baseUrl = normalizeBridgeUrl(customBaseUrl ?? getNanoFileBridgeConfig().baseUrl);
  const query = new URLSearchParams({
    projectCode: project.code,
    projectName: project.name || '',
    fileId: fileRef.id,
    fileName: fileRef.name,
  });
  try {
    const res = await fetchWithTimeout(
      `${baseUrl}/api/helix/file-blob?${query.toString()}`,
      { method: 'GET', mode: 'cors' },
      8000
    );
    if (!res.ok) return null;
    const blob = await res.blob();
    const mimeType =
      blob.type ||
      (fileRef.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/png');
    return new File([blob], fileRef.name, { type: mimeType });
  } catch {
    return null;
  }
}

export function getNanoFileProtocolMarkdown(): string {
  return protocolMarkdown;
}

export async function copyNanoFileProtocolMarkdown(): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(protocolMarkdown);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function downloadNanoFileProtocolMarkdown(): void {
  const blob = new Blob([protocolMarkdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'NANOFILE_BRIDGE_PROTOCOL.md';
  a.click();
  URL.revokeObjectURL(url);
}
