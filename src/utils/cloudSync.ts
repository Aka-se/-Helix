import {
  FieldValue,
  Timestamp,
  collection,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import {
  AppSettings,
  BlueprintAnnotation,
  BlueprintCategory,
  BlueprintFileRef,
  BlueprintFileRole,
  BlueprintMarkerKind,
  BlueprintSheet,
  Project,
  ProjectMilestone,
  ScheduleViewMode,
  Subtask,
  Task,
  TaskPriority,
  TaskStatus,
  ThemeMode,
  UiStyle,
} from '../types';

// Exact schema boundaries synchronized verbatim with firebase-blueprint.json & firestore.rules
export const SCHEMA_LIMITS = {
  idMax: 128,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  datePattern: /^(\d{4}-\d{2}-\d{2})?$/,
  codeMax: 16,
  nameMax: 160,
  stageMax: 120,
  milestoneTitleMax: 160,
  blockerMax: 500,
  ownerMax: 80,
  summaryMax: 2000,
  maxMilestones: 40,
  maxTasks: 150,
  maxSubtasksPerTask: 30,
  maxBlueprints: 20,
  maxBlueprintAnnotations: 150,
  maxFileRefs: 40,
  maxSortOrder: 100000,
} as const;

const VALID_TASK_STATUSES: TaskStatus[] = ['todo', 'in_progress', 'blocked', 'done'];
const VALID_TASK_PRIORITIES: TaskPriority[] = ['high', 'normal', 'low'];
const VALID_THEMES: ThemeMode[] = ['light', 'dark', 'system'];
const VALID_UI_STYLES: UiStyle[] = ['macos', 'instrument', 'helix'];
const VALID_SCHEDULE_VIEWS: ScheduleViewMode[] = ['day', 'week', 'month'];
const VALID_BP_CATEGORIES: BlueprintCategory[] = ['revision', 'modeling', 'rendering', 'general'];
const VALID_BP_KINDS: BlueprintMarkerKind[] = ['pin', 'zone', 'camera'];
const VALID_FILE_ROLES: BlueprintFileRole[] = ['drawing', 'model', 'render', 'other'];

export function sanitizeId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, SCHEMA_LIMITS.idMax);
  if (cleaned.length > 0 && SCHEMA_LIMITS.idPattern.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function sanitizeDateIso(raw: string | undefined | null): string {
  const value = String(raw || '').trim().slice(0, 10);
  return SCHEMA_LIMITS.datePattern.test(value) ? value : '';
}

function clampString(raw: unknown, max: number, fallback = ''): string {
  const str = typeof raw === 'string' ? raw : fallback;
  return str.length > max ? str.slice(0, max) : str;
}

function sanitizeSubtasks(raw: unknown): Subtask[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, SCHEMA_LIMITS.maxSubtasksPerTask).map((s, idx) => ({
    id: sanitizeId(typeof s?.id === 'string' ? s.id : '', `st_${idx}`),
    title: clampString(s?.title, 200, '子项'),
    done: Boolean(s?.done),
  }));
}

function sanitizeTask(raw: Task, idx: number): Task {
  const status: TaskStatus = VALID_TASK_STATUSES.includes(raw.status) ? raw.status : 'todo';
  const priority: TaskPriority = VALID_TASK_PRIORITIES.includes(raw.priority)
    ? raw.priority
    : 'normal';

  const clean: Task = {
    id: sanitizeId(raw.id, `task_${idx}`),
    title: clampString(raw.title, 240, '未命名任务') || '未命名任务',
    status,
    priority,
    scheduledDate: sanitizeDateIso(raw.scheduledDate),
    assignee: clampString(raw.assignee, 80, ''),
  };

  if (typeof raw.startHour === 'number' && Number.isFinite(raw.startHour)) {
    clean.startHour = Math.min(23.5, Math.max(6, raw.startHour));
  }
  if (typeof raw.durationHours === 'number' && Number.isFinite(raw.durationHours)) {
    clean.durationHours = Math.min(12, Math.max(0.5, raw.durationHours));
  }
  if (typeof raw.blockerNote === 'string' && raw.blockerNote.trim()) {
    clean.blockerNote = clampString(raw.blockerNote, 400);
  }
  if (typeof raw.notes === 'string' && raw.notes.trim()) {
    clean.notes = clampString(raw.notes, 1500);
  }
  if (Array.isArray(raw.subtasks) && raw.subtasks.length > 0) {
    clean.subtasks = sanitizeSubtasks(raw.subtasks);
  }
  if (
    typeof raw.reminderMinutesBefore === 'number' &&
    Number.isFinite(raw.reminderMinutesBefore)
  ) {
    const val = Math.round(raw.reminderMinutesBefore);
    if (val === -1 || (val >= 0 && val <= 1440)) {
      clean.reminderMinutesBefore = val;
    }
  }

  return clean;
}

function sanitizeMilestones(raw: unknown): ProjectMilestone[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, SCHEMA_LIMITS.maxMilestones).map((m, idx) => ({
    id: sanitizeId(typeof m?.id === 'string' ? m.id : '', `ms_${idx}`),
    title: clampString(m?.title, SCHEMA_LIMITS.milestoneTitleMax, '阶段节点') || '阶段节点',
    date: sanitizeDateIso(m?.date),
    done: Boolean(m?.done),
  }));
}

function sanitizeBlueprintSheets(raw: unknown): BlueprintSheet[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, SCHEMA_LIMITS.maxBlueprints).map((s, idx) => ({
    id: sanitizeId(typeof s?.id === 'string' ? s.id : '', `bp_${idx}`),
    name: clampString(s?.name, 120, '项目总图') || '项目总图',
    assetId: sanitizeId(typeof s?.assetId === 'string' ? s.assetId : '', `asset_${idx}`),
    mimeType: clampString(s?.mimeType, 80, 'image/png'),
    fileName: clampString(s?.fileName, 180, 'plan.png'),
    pageCount: Math.max(1, Math.min(200, Math.round(Number(s?.pageCount) || 1))),
    revision: Math.max(1, Math.min(999, Math.round(Number(s?.revision) || 1))),
    updatedAt: sanitizeDateIso(s?.updatedAt) || new Date().toISOString().slice(0, 10),
  }));
}

function sanitizeBlueprintAnnotations(raw: unknown): BlueprintAnnotation[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, SCHEMA_LIMITS.maxBlueprintAnnotations).map((a, idx) => {
    const kind: BlueprintMarkerKind = VALID_BP_KINDS.includes(a?.kind) ? a.kind : 'pin';
    const category: BlueprintCategory = VALID_BP_CATEGORIES.includes(a?.category)
      ? a.category
      : 'general';
    const x = Math.min(100, Math.max(0, Number(a?.x) || 50));
    const y = Math.min(100, Math.max(0, Number(a?.y) || 50));
    const clean: BlueprintAnnotation = {
      id: sanitizeId(typeof a?.id === 'string' ? a.id : '', `ann_${idx}`),
      sheetId: sanitizeId(typeof a?.sheetId === 'string' ? a.sheetId : '', 'bp_0'),
      pageIndex: Math.max(1, Math.min(200, Math.round(Number(a?.pageIndex) || 1))),
      kind,
      category,
      label: clampString(a?.label, 160, '标注点') || '标注点',
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
    };
    if (typeof a?.taskId === 'string' && a.taskId.trim()) {
      clean.taskId = sanitizeId(a.taskId, 'task');
    }
    if (kind === 'zone') {
      clean.width = Math.round(Math.min(100, Math.max(2, Number(a?.width) || 16)) * 100) / 100;
      clean.height = Math.round(Math.min(100, Math.max(2, Number(a?.height) || 12)) * 100) / 100;
    }
    if (kind === 'camera') {
      const deg = Number(a?.angle);
      clean.angle = Number.isFinite(deg) ? Math.round(((deg % 360) + 360) % 360) : 0;
      const fov = Number(a?.fov);
      clean.fov = Number.isFinite(fov) ? Math.min(120, Math.max(25, Math.round(fov))) : 62;
    }
    if (typeof a?.note === 'string' && a.note.trim()) {
      clean.note = clampString(a.note, 500);
    }
    if (Array.isArray(a?.fileRefs) && a.fileRefs.length > 0) {
      clean.fileRefs = a.fileRefs
        .filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0)
        .slice(0, 12)
        .map((id: string) => sanitizeId(id, 'ref'));
    }
    return clean;
  });
}

function sanitizeFileRefs(raw: unknown): BlueprintFileRef[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, SCHEMA_LIMITS.maxFileRefs).map((f, idx) => {
    const role: BlueprintFileRole = VALID_FILE_ROLES.includes(f?.role) ? f.role : 'drawing';
    const clean: BlueprintFileRef = {
      id: sanitizeId(typeof f?.id === 'string' ? f.id : '', `ref_${idx}`),
      name: clampString(f?.name, 160, '未命名文件') || '未命名文件',
      role,
      changed: Boolean(f?.changed),
    };
    if (typeof f?.version === 'string' && f.version.trim()) {
      clean.version = clampString(f.version.trim(), 24);
    }
    if (typeof f?.note === 'string' && f.note.trim()) {
      clean.note = clampString(f.note.trim(), 240);
    }
    return clean;
  });
}

export interface CloudProjectPayload {
  id: string;
  ownerId: string;
  code: string;
  name: string;
  currentStage: string;
  nextMilestone: string;
  nextMilestoneDate: string;
  milestones: ProjectMilestone[];
  keyBlocker: string;
  owner: string;
  summary: string;
  swatchShade: 0 | 1 | 2 | 3 | 4;
  archived: boolean;
  sortOrder: number;
  tasks: Task[];
  blueprints: BlueprintSheet[];
  blueprintAnnotations: BlueprintAnnotation[];
  fileRefs: BlueprintFileRef[];
}

export interface CloudProjectDocument extends CloudProjectPayload {
  createdAt: Timestamp | FieldValue;
  updatedAt: Timestamp | FieldValue;
}

export function sanitizeProjectForCloud(
  project: Project,
  ownerId: string,
  sortOrder: number
): CloudProjectPayload {
  const shadeNum = Math.round(Number(project.swatchShade));
  const swatchShade = (
    Number.isFinite(shadeNum) && shadeNum >= 0 && shadeNum <= 4 ? shadeNum : 0
  ) as 0 | 1 | 2 | 3 | 4;

  const safeId = sanitizeId(project.id, 'proj');
  const safeCode = clampString(project.code, SCHEMA_LIMITS.codeMax, '01').trim() || '01';
  const safeName = clampString(project.name, SCHEMA_LIMITS.nameMax, '未命名项目').trim() || '未命名项目';

  return {
    id: safeId,
    ownerId: sanitizeId(ownerId, 'user'),
    code: safeCode,
    name: safeName,
    currentStage: clampString(project.currentStage, SCHEMA_LIMITS.stageMax, ''),
    nextMilestone: clampString(project.nextMilestone, SCHEMA_LIMITS.milestoneTitleMax, ''),
    nextMilestoneDate: sanitizeDateIso(project.nextMilestoneDate),
    milestones: sanitizeMilestones(project.milestones),
    keyBlocker: clampString(project.keyBlocker, SCHEMA_LIMITS.blockerMax, ''),
    owner: clampString(project.owner, SCHEMA_LIMITS.ownerMax, ''),
    summary: clampString(project.summary, SCHEMA_LIMITS.summaryMax, ''),
    swatchShade,
    archived: Boolean(project.archived),
    sortOrder: Math.min(SCHEMA_LIMITS.maxSortOrder, Math.max(0, Math.round(sortOrder))),
    tasks: Array.isArray(project.tasks)
      ? project.tasks.slice(0, SCHEMA_LIMITS.maxTasks).map(sanitizeTask)
      : [],
    blueprints: sanitizeBlueprintSheets(project.blueprints),
    blueprintAnnotations: sanitizeBlueprintAnnotations(project.blueprintAnnotations),
    fileRefs: sanitizeFileRefs(project.fileRefs),
  };
}

export function cloudDocToProject(data: Record<string, unknown>, docId: string): Project {
  const shadeNum = Math.round(Number(data.swatchShade));
  const swatchShade = (
    Number.isFinite(shadeNum) && shadeNum >= 0 && shadeNum <= 4 ? shadeNum : 0
  ) as 0 | 1 | 2 | 3 | 4;

  return {
    id: typeof data.id === 'string' && data.id ? data.id : docId,
    code: typeof data.code === 'string' ? data.code : '01',
    name: typeof data.name === 'string' ? data.name : '未命名项目',
    currentStage: typeof data.currentStage === 'string' ? data.currentStage : '',
    nextMilestone: typeof data.nextMilestone === 'string' ? data.nextMilestone : '',
    nextMilestoneDate: typeof data.nextMilestoneDate === 'string' ? data.nextMilestoneDate : '',
    milestones: sanitizeMilestones(data.milestones),
    keyBlocker: typeof data.keyBlocker === 'string' ? data.keyBlocker : '',
    owner: typeof data.owner === 'string' ? data.owner : '',
    summary: typeof data.summary === 'string' ? data.summary : '',
    swatchShade,
    archived: Boolean(data.archived),
    tasks: Array.isArray(data.tasks) ? (data.tasks as Task[]).map(sanitizeTask) : [],
    blueprints: sanitizeBlueprintSheets(data.blueprints),
    blueprintAnnotations: sanitizeBlueprintAnnotations(data.blueprintAnnotations),
    fileRefs: sanitizeFileRefs(data.fileRefs),
  };
}

export function projectSignature(project: Project, sortOrder: number): string {
  return JSON.stringify({
    ...sanitizeProjectForCloud(project, 'sig', sortOrder),
    ownerId: undefined,
  });
}

export function sanitizePreferencesForCloud(settings: AppSettings, ownerId: string) {
  const theme: ThemeMode = VALID_THEMES.includes(settings.theme) ? settings.theme : 'light';
  const uiStyle: UiStyle =
    settings.uiStyle && VALID_UI_STYLES.includes(settings.uiStyle) ? settings.uiStyle : 'macos';
  const defaultScheduleView: ScheduleViewMode = VALID_SCHEDULE_VIEWS.includes(
    settings.defaultScheduleView
  )
    ? settings.defaultScheduleView
    : 'week';

  return {
    ownerId: sanitizeId(ownerId, 'user'),
    theme,
    uiStyle,
    defaultScheduleView,
    compactIndex: Boolean(settings.compactIndex),
    schedulingMode: Boolean(settings.schedulingMode),
  };
}

/**
 * Commit only changed / added / deleted project documents in batches.
 * Guarantees createdAt/ownerId/id are never mutated during updates.
 */
export async function syncProjectDiffToCloud(
  uid: string,
  prevProjects: Project[],
  nextProjects: Project[],
  knownCloudIds: Set<string>
): Promise<number> {
  const prevMap = new Map<string, { project: Project; sortOrder: number }>();
  prevProjects.forEach((p, idx) => {
    prevMap.set(sanitizeId(p.id, `proj_${idx}`), { project: p, sortOrder: idx });
  });

  const nextMap = new Map<string, { project: Project; sortOrder: number }>();
  nextProjects.forEach((p, idx) => {
    nextMap.set(sanitizeId(p.id, `proj_${idx}`), { project: p, sortOrder: idx });
  });

  type PendingOp =
    | { kind: 'create'; id: string; payload: CloudProjectPayload }
    | { kind: 'update'; id: string; payload: CloudProjectPayload }
    | { kind: 'delete'; id: string };

  const ops: PendingOp[] = [];

  // Identify creates & updates
  nextMap.forEach(({ project, sortOrder }, safeId) => {
    const prevEntry = prevMap.get(safeId);
    const existsInCloud = knownCloudIds.has(safeId);

    if (!existsInCloud) {
      ops.push({
        kind: 'create',
        id: safeId,
        payload: sanitizeProjectForCloud({ ...project, id: safeId }, uid, sortOrder),
      });
      return;
    }

    if (
      !prevEntry ||
      projectSignature(prevEntry.project, prevEntry.sortOrder) !==
        projectSignature(project, sortOrder)
    ) {
      ops.push({
        kind: 'update',
        id: safeId,
        payload: sanitizeProjectForCloud({ ...project, id: safeId }, uid, sortOrder),
      });
    }
  });

  // Identify deletes
  prevMap.forEach((_, safeId) => {
    if (!nextMap.has(safeId) && knownCloudIds.has(safeId)) {
      ops.push({ kind: 'delete', id: safeId });
    }
  });

  if (ops.length === 0) return 0;

  const basePath = `users/${uid}/projects`;
  const CHUNK_SIZE = 350;

  try {
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const chunk = ops.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const op of chunk) {
        const ref = doc(collection(db, 'users', uid, 'projects'), op.id);
        if (op.kind === 'create') {
          batch.set(ref, {
            ...op.payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (op.kind === 'update') {
          const {
            code,
            name,
            currentStage,
            nextMilestone,
            nextMilestoneDate,
            milestones,
            keyBlocker,
            owner,
            summary,
            swatchShade,
            archived,
            sortOrder,
            tasks,
            blueprints,
            blueprintAnnotations,
            fileRefs,
          } = op.payload;
          batch.update(ref, {
            code,
            name,
            currentStage,
            nextMilestone,
            nextMilestoneDate,
            milestones,
            keyBlocker,
            owner,
            summary,
            swatchShade,
            archived,
            sortOrder,
            tasks,
            blueprints,
            blueprintAnnotations,
            fileRefs,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.delete(ref);
        }
      }
      await batch.commit();
      for (const op of chunk) {
        if (op.kind === 'create') knownCloudIds.add(op.id);
        if (op.kind === 'delete') knownCloudIds.delete(op.id);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }

  return ops.length;
}

/**
 * Full synchronization for explicit migration, smart backup merge, or demo reset.
 */
export async function replaceOrUpsertCloudProjects(
  uid: string,
  projects: Project[],
  knownCloudIds: Set<string>,
  deleteMissingCloudDocs: boolean
): Promise<number> {
  const basePath = `users/${uid}/projects`;
  const targetIds = new Set<string>();

  type PendingOp =
    | { kind: 'create'; id: string; payload: CloudProjectPayload }
    | { kind: 'update'; id: string; payload: CloudProjectPayload }
    | { kind: 'delete'; id: string };

  const ops: PendingOp[] = [];

  projects.forEach((p, idx) => {
    const safeId = sanitizeId(p.id, `proj_${idx}`);
    targetIds.add(safeId);
    const payload = sanitizeProjectForCloud({ ...p, id: safeId }, uid, idx);
    if (knownCloudIds.has(safeId)) {
      ops.push({ kind: 'update', id: safeId, payload });
    } else {
      ops.push({ kind: 'create', id: safeId, payload });
    }
  });

  if (deleteMissingCloudDocs) {
    knownCloudIds.forEach((existingId) => {
      if (!targetIds.has(existingId)) {
        ops.push({ kind: 'delete', id: existingId });
      }
    });
  }

  if (ops.length === 0) return 0;

  const CHUNK_SIZE = 350;
  try {
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const chunk = ops.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const op of chunk) {
        const ref = doc(collection(db, 'users', uid, 'projects'), op.id);
        if (op.kind === 'create') {
          batch.set(ref, {
            ...op.payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (op.kind === 'update') {
          const {
            code,
            name,
            currentStage,
            nextMilestone,
            nextMilestoneDate,
            milestones,
            keyBlocker,
            owner,
            summary,
            swatchShade,
            archived,
            sortOrder,
            tasks,
            blueprints,
            blueprintAnnotations,
            fileRefs,
          } = op.payload;
          batch.update(ref, {
            code,
            name,
            currentStage,
            nextMilestone,
            nextMilestoneDate,
            milestones,
            keyBlocker,
            owner,
            summary,
            swatchShade,
            archived,
            sortOrder,
            tasks,
            blueprints,
            blueprintAnnotations,
            fileRefs,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.delete(ref);
        }
      }
      await batch.commit();
      for (const op of chunk) {
        if (op.kind === 'create') knownCloudIds.add(op.id);
        if (op.kind === 'delete') knownCloudIds.delete(op.id);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }

  return ops.length;
}

export async function syncPreferencesToCloud(
  uid: string,
  settings: AppSettings,
  existsInCloud: boolean
): Promise<void> {
  const path = `users/${uid}/preferences/workspace`;
  const ref = doc(db, 'users', uid, 'preferences', 'workspace');
  const clean = sanitizePreferencesForCloud(settings, uid);

  try {
    if (existsInCloud) {
      await updateDoc(ref, {
        theme: clean.theme,
        uiStyle: clean.uiStyle,
        defaultScheduleView: clean.defaultScheduleView,
        compactIndex: clean.compactIndex,
        schedulingMode: clean.schedulingMode,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existsInCloud ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export interface MergeArchiveResult {
  merged: Project[];
  addedProjects: number;
  updatedProjects: number;
  addedTasks: number;
}

/**
 * Non-destructive smart merge of two project archive lists.
 * Preserves all existing projects & tasks, merges matching projects by ID, and appends new ones.
 */
export function mergeProjectArchives(existing: Project[], incoming: Project[]): MergeArchiveResult {
  const byId = new Map<string, Project>();
  const orderedIds: string[] = [];

  existing.forEach((p, idx) => {
    const safeId = sanitizeId(p.id, `proj_${idx}`);
    byId.set(safeId, { ...p, id: safeId });
    orderedIds.push(safeId);
  });

  let addedProjects = 0;
  let updatedProjects = 0;
  let addedTasks = 0;

  incoming.forEach((inc, idx) => {
    const safeId = sanitizeId(inc.id, `imp_${idx}`);
    const current = byId.get(safeId);

    if (!current) {
      byId.set(safeId, { ...inc, id: safeId });
      orderedIds.push(safeId);
      addedProjects += 1;
      addedTasks += Array.isArray(inc.tasks) ? inc.tasks.length : 0;
      return;
    }

    // Merge tasks by ID (keep existing tasks, append missing incoming tasks)
    const taskMap = new Map<string, Task>();
    const taskOrder: string[] = [];
    current.tasks.forEach((t) => {
      taskMap.set(t.id, t);
      taskOrder.push(t.id);
    });
    let projectAddedTasks = 0;
    (inc.tasks ?? []).forEach((t) => {
      if (!taskMap.has(t.id)) {
        taskMap.set(t.id, t);
        taskOrder.push(t.id);
        projectAddedTasks += 1;
      }
    });

    // Merge milestones by ID
    const msMap = new Map<string, ProjectMilestone>();
    const msOrder: string[] = [];
    (current.milestones ?? []).forEach((m) => {
      msMap.set(m.id, m);
      msOrder.push(m.id);
    });
    (inc.milestones ?? []).forEach((m) => {
      if (!msMap.has(m.id)) {
        msMap.set(m.id, m);
        msOrder.push(m.id);
      }
    });

    // Merge blueprints, blueprintAnnotations, and fileRefs by ID
    const bpMap = new Map<string, BlueprintSheet>();
    const bpOrder: string[] = [];
    (current.blueprints ?? []).forEach((b) => {
      bpMap.set(b.id, b);
      bpOrder.push(b.id);
    });
    (inc.blueprints ?? []).forEach((b) => {
      if (!bpMap.has(b.id)) {
        bpMap.set(b.id, b);
        bpOrder.push(b.id);
      }
    });

    const annMap = new Map<string, BlueprintAnnotation>();
    const annOrder: string[] = [];
    (current.blueprintAnnotations ?? []).forEach((a) => {
      annMap.set(a.id, a);
      annOrder.push(a.id);
    });
    (inc.blueprintAnnotations ?? []).forEach((a) => {
      if (!annMap.has(a.id)) {
        annMap.set(a.id, a);
        annOrder.push(a.id);
      }
    });

    const refMap = new Map<string, BlueprintFileRef>();
    const refOrder: string[] = [];
    (current.fileRefs ?? []).forEach((f) => {
      refMap.set(f.id, f);
      refOrder.push(f.id);
    });
    (inc.fileRefs ?? []).forEach((f) => {
      if (!refMap.has(f.id)) {
        refMap.set(f.id, f);
        refOrder.push(f.id);
      }
    });

    if (
      projectAddedTasks > 0 ||
      msOrder.length > (current.milestones?.length ?? 0) ||
      bpOrder.length > (current.blueprints?.length ?? 0) ||
      annOrder.length > (current.blueprintAnnotations?.length ?? 0) ||
      refOrder.length > (current.fileRefs?.length ?? 0)
    ) {
      updatedProjects += 1;
      addedTasks += projectAddedTasks;
    }

    byId.set(safeId, {
      ...current,
      tasks: taskOrder.map((id) => taskMap.get(id)!),
      milestones: msOrder.map((id) => msMap.get(id)!),
      ...(bpOrder.length > 0 ? { blueprints: bpOrder.map((id) => bpMap.get(id)!) } : {}),
      ...(annOrder.length > 0
        ? { blueprintAnnotations: annOrder.map((id) => annMap.get(id)!) }
        : {}),
      ...(refOrder.length > 0 ? { fileRefs: refOrder.map((id) => refMap.get(id)!) } : {}),
    });
  });

  return {
    merged: orderedIds.map((id) => byId.get(id)!),
    addedProjects,
    updatedProjects,
    addedTasks,
  };
}

// Local safety snapshot & quota utilities
const SNAPSHOT_KEY = 'helix_archive_safety_snapshot_v1';

export interface SafetySnapshot {
  savedAt: string;
  reason: string;
  projects: Project[];
}

export function saveSafetySnapshot(projects: Project[], reason: string): void {
  try {
    const snapshot: SafetySnapshot = {
      savedAt: new Date().toISOString(),
      reason,
      projects,
    };
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore if quota exceeded
  }
}

export function loadSafetySnapshot(): SafetySnapshot | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SafetySnapshot;
    if (Array.isArray(parsed?.projects) && parsed.projects.length > 0) {
      return parsed;
    }
  } catch {
    // Ignore malformed snapshot
  }
  return null;
}

export interface LocalStorageMetrics {
  usedBytes: number;
  usedKB: number;
  percentOfBudget: number;
  isNearLimit: boolean;
}

export function getLocalStorageMetrics(): LocalStorageMetrics {
  const SOFT_BUDGET_BYTES = 4.5 * 1024 * 1024; // ~4.5 MB safe budget
  let usedBytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('helix_')) continue;
      const val = localStorage.getItem(key) ?? '';
      usedBytes += (key.length + val.length) * 2; // UTF-16 bytes
    }
  } catch {
    // Ignore storage access errors
  }
  const percentOfBudget = Math.min(100, Math.round((usedBytes / SOFT_BUDGET_BYTES) * 100));
  return {
    usedBytes,
    usedKB: Math.max(1, Math.round(usedBytes / 1024)),
    percentOfBudget,
    isNearLimit: percentOfBudget >= 75,
  };
}
