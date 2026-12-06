import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import type { StudioProjectSummary } from '../shared/contracts.js';

interface RegistryPayload {
  projects: StudioProjectSummary[];
}

/** Generates a stable URL-safe ID derived deterministically from a workspace directory path. */
export function buildStudioProjectId(projectDir: string, name: string): string {
  const normalized = resolve(projectDir).toLowerCase();
  const hash = createHash('sha1').update(normalized).digest('hex').slice(0, 6);
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'mochi-game';
  return `${slug}-${hash}`;
}

/**
 * File-backed registry persisting projects created or opened in Mochi Studio.
 * Automatically prunes missing directories and supports an injectable file path for clean tests.
 */
export class StudioProjectRegistry {
  private readonly filePath: string;
  private projects: StudioProjectSummary[] = [];

  constructor(registryFilePath?: string) {
    this.filePath = resolve(registryFilePath ?? join(homedir(), '.mochi', 'studio-projects.json'));
    this.load();
  }

  /** Lists active Studio projects sorted by most recently opened first. */
  list(): StudioProjectSummary[] {
    const valid = this.projects.filter((p) => existsSync(p.projectDir));
    if (valid.length !== this.projects.length) {
      this.projects = valid;
      this.save();
    }
    return [...this.projects].sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt));
  }

  /** Finds a registered project by Studio ID. */
  getById(id: string): StudioProjectSummary | undefined {
    const found = this.projects.find((p) => p.id === id);
    if (!found || !existsSync(found.projectDir)) return undefined;
    return found;
  }

  /** Inserts or refreshes a project entry and persists it cleanly to disk. */
  upsert(input: {
    name?: string;
    projectDir: string;
    template?: string;
    createdAt?: string;
  }): StudioProjectSummary {
    const absDir = resolve(input.projectDir);
    const name = input.name?.trim() || basename(absDir) || 'mochi-game';
    const id = buildStudioProjectId(absDir, name);
    const now = new Date().toISOString();
    const existing = this.projects.find((p) => p.id === id || resolve(p.projectDir) === absDir);

    const record: StudioProjectSummary = {
      id: existing?.id ?? id,
      name,
      projectDir: absDir,
      template: input.template ?? existing?.template ?? 'blank',
      createdAt: input.createdAt ?? existing?.createdAt ?? now,
      lastOpenedAt: now,
    };

    this.projects = [record, ...this.projects.filter((p) => p.id !== record.id)];
    this.save();
    return record;
  }

  /** Updates the `lastOpenedAt` timestamp for a registered project. */
  touch(id: string): StudioProjectSummary | undefined {
    const existing = this.getById(id);
    if (!existing) return undefined;
    const updated: StudioProjectSummary = {
      ...existing,
      lastOpenedAt: new Date().toISOString(),
    };
    this.projects = [updated, ...this.projects.filter((p) => p.id !== id)];
    this.save();
    return updated;
  }

  /** Unregisters a project from Studio history without deleting files on disk. */
  remove(id: string): boolean {
    const next = this.projects.filter((p) => p.id !== id);
    if (next.length === this.projects.length) return false;
    this.projects = next;
    this.save();
    return true;
  }

  private load(): void {
    if (!existsSync(this.filePath)) {
      this.projects = [];
      return;
    }
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as Partial<RegistryPayload>;
      this.projects = Array.isArray(parsed.projects) ? parsed.projects : [];
    } catch {
      this.projects = [];
    }
  }

  private save(): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify({ projects: this.projects }, null, 2), 'utf8');
  }
}
