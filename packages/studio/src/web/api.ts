import type {
  StudioCreateProjectInput,
  StudioEditorLaunchResult,
  StudioHealthInfo,
  StudioHubEntry,
  StudioOtaManifest,
  StudioOtaStatus,
  StudioProgressEvent,
  StudioProjectSummary,
  StudioReleaseReport,
  StudioRuntimeStatus,
  StudioTemplateMeta,
  StudioWorkspaceDetail,
} from '../shared/contracts.js';

/** Error surfaced by the Studio REST client preserving `MOCHI_*` codes and remediation hints. */
export class StudioApiError extends Error {
  readonly code: string;
  readonly hint?: string;

  constructor(code: string, message: string, hint?: string) {
    super(message);
    this.name = 'StudioApiError';
    this.code = code;
    if (hint !== undefined) this.hint = hint;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const payload = (await res.json()) as {
    error?: { code?: string; message?: string; hint?: string };
  } & T;

  if (!res.ok) {
    throw new StudioApiError(
      payload.error?.code ?? 'MOCHI_S500_HTTP_ERROR',
      payload.error?.message ?? `Studio request failed with status ${res.status}.`,
      payload.error?.hint,
    );
  }
  return payload;
}

export function fetchHealth(): Promise<StudioHealthInfo> {
  return requestJson<StudioHealthInfo>('/api/health');
}

export async function fetchTemplates(): Promise<readonly StudioTemplateMeta[]> {
  const res = await requestJson<{ templates: StudioTemplateMeta[] }>('/api/templates');
  return res.templates;
}

export async function fetchProjects(): Promise<readonly StudioProjectSummary[]> {
  const res = await requestJson<{ projects: StudioProjectSummary[] }>('/api/projects');
  return res.projects;
}

export async function pickDirectory(title?: string, defaultPath?: string): Promise<string | null> {
  const res = await requestJson<{ path: string | null }>('/api/system/pick-directory', {
    method: 'POST',
    body: JSON.stringify({
      ...(title !== undefined ? { title } : {}),
      ...(defaultPath !== undefined ? { defaultPath } : {}),
    }),
  });
  return res.path;
}

export async function createProject(
  input: StudioCreateProjectInput,
): Promise<StudioProjectSummary> {
  const res = await requestJson<{ project: StudioProjectSummary }>('/api/projects', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.project;
}

export async function openExistingProject(projectDir: string): Promise<StudioProjectSummary> {
  const res = await requestJson<{ project: StudioProjectSummary }>('/api/projects/open', {
    method: 'POST',
    body: JSON.stringify({ projectDir }),
  });
  return res.project;
}

export async function removeProjectFromRecents(projectId: string): Promise<void> {
  await requestJson<{ removed: boolean }>(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
}

export function fetchWorkspaceDetail(projectId: string): Promise<StudioWorkspaceDetail> {
  return requestJson<StudioWorkspaceDetail>(`/api/projects/${encodeURIComponent(projectId)}`);
}

export function getProjectAssetUrl(projectId: string, assetPath: string): string {
  const normalized = assetPath.replace(/\\/g, '/').replace(/^\/+/, '');
  return `/api/projects/${encodeURIComponent(projectId)}/assets?path=${encodeURIComponent(normalized)}`;
}

export async function playProject(projectId: string): Promise<StudioRuntimeStatus> {
  const res = await requestJson<{ runtime: StudioRuntimeStatus }>(
    `/api/projects/${encodeURIComponent(projectId)}/play`,
    { method: 'POST', body: '{}' },
  );
  return res.runtime;
}

export async function stopProject(projectId: string): Promise<StudioRuntimeStatus> {
  const res = await requestJson<{ runtime: StudioRuntimeStatus }>(
    `/api/projects/${encodeURIComponent(projectId)}/stop`,
    { method: 'POST', body: '{}' },
  );
  return res.runtime;
}

export function reloadProject(
  projectId: string,
): Promise<{ readonly runtime: StudioRuntimeStatus; readonly typegenDurationMs: number }> {
  return requestJson<{ runtime: StudioRuntimeStatus; typegenDurationMs: number }>(
    `/api/projects/${encodeURIComponent(projectId)}/reload`,
    { method: 'POST', body: '{}' },
  );
}

export function openInVsCode(
  projectId: string,
  filePath?: string,
  line?: number,
): Promise<StudioEditorLaunchResult> {
  return requestJson<StudioEditorLaunchResult>(
    `/api/projects/${encodeURIComponent(projectId)}/vscode`,
    {
      method: 'POST',
      body: JSON.stringify({
        ...(filePath !== undefined ? { filePath } : {}),
        ...(line !== undefined ? { line } : {}),
      }),
    },
  );
}

export function prepareProjectRelease(projectId: string): Promise<StudioReleaseReport> {
  return requestJson<StudioReleaseReport>(
    `/api/projects/${encodeURIComponent(projectId)}/release`,
    { method: 'POST', body: '{}' },
  );
}

export async function searchHubCatalog(query: string): Promise<readonly StudioHubEntry[]> {
  const res = await requestJson<{ plugins: StudioHubEntry[] }>(
    `/api/hub?q=${encodeURIComponent(query)}`,
  );
  return res.plugins;
}

export async function installHubPlugin(
  projectId: string,
  plugin: string,
): Promise<{ readonly pluginName: string; readonly version: string }> {
  const res = await requestJson<{ installed: { pluginName: string; version: string } }>(
    `/api/projects/${encodeURIComponent(projectId)}/plugins`,
    {
      method: 'POST',
      body: JSON.stringify({ plugin }),
    },
  );
  return res.installed;
}

export async function fetchOtaStatus(): Promise<StudioOtaStatus> {
  const res = await requestJson<{ status: StudioOtaStatus }>('/api/ota/status');
  return res.status;
}

export async function checkOtaUpdates(feedUrl?: string): Promise<StudioOtaStatus> {
  const res = await requestJson<{ status: StudioOtaStatus }>('/api/ota/check', {
    method: 'POST',
    body: JSON.stringify(feedUrl ? { feedUrl } : {}),
  });
  return res.status;
}

export async function applyOtaUpdate(options?: {
  readonly feedUrl?: string;
  readonly manifest?: StudioOtaManifest;
  readonly restart?: boolean;
}): Promise<{
  readonly status: StudioOtaStatus;
  readonly appliedVersion: string;
  readonly updatedFiles: number;
  readonly removedObsolete: number;
  readonly cleanedBytes: number;
  readonly restartRequired: boolean;
}> {
  return requestJson('/api/ota/apply', {
    method: 'POST',
    body: JSON.stringify(options ?? {}),
  });
}

export async function cleanOtaJunk(): Promise<{
  readonly cleanedBytes: number;
  readonly removedPaths: readonly string[];
  readonly status: StudioOtaStatus;
}> {
  return requestJson('/api/ota/clean', {
    method: 'POST',
    body: '{}',
  });
}

/** Subscribes cleanly to silent background task progress events streamed via `/api/events`. */
export function subscribeStudioEvents(
  onProgress: (event: StudioProgressEvent) => void,
): () => void {
  if (typeof EventSource === 'undefined') {
    return () => {};
  }
  const source = new EventSource('/api/events');
  const listener = (raw: MessageEvent<string>): void => {
    try {
      const parsed = JSON.parse(raw.data) as StudioProgressEvent;
      onProgress(parsed);
    } catch {
      // Ignore malformed heartbeat messages
    }
  };
  source.addEventListener('progress', listener as EventListener);
  return () => {
    source.removeEventListener('progress', listener as EventListener);
    source.close();
  };
}
