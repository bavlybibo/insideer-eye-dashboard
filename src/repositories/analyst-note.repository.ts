import "server-only";

import path from "node:path";

import { JsonFileStore } from "@/repositories/json-file-store";
import { RepositoryError } from "@/repositories/repository-error";
import type {
  ActorReference,
  AnalystNote,
  CreateAnalystNoteInput,
  ScopeReference,
  UpdateAnalystNoteInput,
} from "@/types/decision-control-plane";

type StoredNote = AnalystNote & ScopeReference;
type AnalystNoteStore = { notes: StoredNote[] };

export class FileAnalystNoteRepository {
  private readonly store: JsonFileStore<AnalystNoteStore>;

  constructor(filePath = path.join(process.env.INSIDEER_EYE_DATA_DIR ?? process.cwd(), ".insideer-eye-data", "analyst-notes.json")) {
    this.store = new JsonFileStore(filePath, () => ({ notes: [] }));
  }

  async list(decisionId: string, scope: ScopeReference) {
    const data = await this.store.read();
    return data.notes
      .filter((note) => note.decisionId === decisionId && this.inScope(note, scope))
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async create(
    decisionId: string,
    input: CreateAnalystNoteInput,
    author: ActorReference,
    scope: ScopeReference,
  ): Promise<AnalystNote> {
    const now = new Date().toISOString();
    const note: StoredNote = {
      id: `NOTE-${crypto.randomUUID()}`,
      decisionId,
      author,
      content: input.content.trim(),
      mentions: (input.mentionIds ?? []).map((id) => ({ id, displayName: id, type: "user" as const })),
      createdAt: now,
      auditReference: `AUD-NOTE-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      visibility: input.visibility,
      version: 1,
      ...scope,
    };
    await this.store.update((current) => ({ notes: [...current.notes, note] }));
    return note;
  }

  async update(
    decisionId: string,
    noteId: string,
    input: UpdateAnalystNoteInput,
    version: number,
    actor: ActorReference,
    canManageAll: boolean,
    scope: ScopeReference,
  ): Promise<AnalystNote> {
    let updated!: AnalystNote;
    await this.store.update((current) => {
      const index = current.notes.findIndex((note) => note.id === noteId && note.decisionId === decisionId && this.inScope(note, scope));
      const existing = current.notes[index];
      if (!existing) throw new RepositoryError("VALIDATION_ERROR", "Analyst note not found.");
      if (existing.author.id !== actor.id && !canManageAll) {
        throw new RepositoryError("PERMISSION_DENIED", "Only the author or a notes manager may edit this note.");
      }
      if (existing.version !== version) {
        throw new RepositoryError("VERSION_CONFLICT", "The analyst note changed while it was being edited.", {
          submittedVersion: version,
          latestVersion: existing.version,
          latest: existing,
        });
      }
      const next: StoredNote = {
        ...existing,
        ...input,
        content: input.content?.trim() ?? existing.content,
        updatedAt: new Date().toISOString(),
        version: existing.version + 1,
      };
      const notes = [...current.notes];
      notes[index] = next;
      updated = next;
      return { notes };
    });
    return updated;
  }

  async delete(
    decisionId: string,
    noteId: string,
    actor: ActorReference,
    canManageAll: boolean,
    scope: ScopeReference,
  ) {
    await this.store.update((current) => {
      const existing = current.notes.find((note) => note.id === noteId && note.decisionId === decisionId && this.inScope(note, scope));
      if (!existing) throw new RepositoryError("VALIDATION_ERROR", "Analyst note not found.");
      if (existing.author.id !== actor.id && !canManageAll) {
        throw new RepositoryError("PERMISSION_DENIED", "Only the author or a notes manager may delete this note.");
      }
      return { notes: current.notes.filter((note) => note.id !== noteId) };
    });
  }

  private inScope(note: StoredNote, scope: ScopeReference) {
    return note.tenantId === scope.tenantId
      && note.organizationId === scope.organizationId
      && note.environmentId === scope.environmentId;
  }
}

export const analystNoteRepository = new FileAnalystNoteRepository();
