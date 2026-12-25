import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  FileUp,
  Hand,
  Link2,
  MapPin,
  Maximize2,
  Pencil,
  Plus,
  RefreshCw,
  SquareDashed,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BlueprintAnnotation,
  BlueprintCategory,
  BlueprintFileRef,
  BlueprintFileRole,
  BlueprintSheet,
  Project,
  Task,
  UiStyle,
} from '../types';
import {
  RenderedBlueprintPage,
  deleteBlueprintAsset,
  renderBlueprintAssetPage,
  saveBlueprintAssetFromFile,
  saveSampleMasterPlanAsset,
} from '../utils/blueprintAssets';
import { addDays, formatShortDate } from '../utils/date';
import {
  ackFileChangeInNanoFile,
  fetchProjectFilesFromNanoFile,
  mergeNanoFileRefs,
  pullBlueprintFileFromNanoFile,
  revealFileInNanoFile,
} from '../utils/nanoFileBridge';
import { getPrimaryBtnClass } from '../utils/themeStyles';
import { PWAInstallControl } from './PWAInstallControl';

type BlueprintTool = 'pan' | 'pin' | 'zone' | 'camera';
type CategoryFilter = 'all' | BlueprintCategory;
type ProgressSlice = 'all' | 'active' | 'this_week' | 'blocked';

interface BlueprintPlaneProps {
  projects: Project[];
  activeProjectId: string | null;
  selectedTaskId: string | null;
  todayIso: string;
  uiStyle: UiStyle;
  isCompactLayout?: boolean;
  onSwitchToSchedule: () => void;
  onChangeActiveProject: (projectId: string) => void;
  onUpdateProject: (updated: Project) => void;
  onSelectTask: (projectId: string, taskId: string) => void;
  onToggleTaskDone: (projectId: string, taskId: string) => void;
  onEditTask: (projectId: string, task: Task) => void;
  onJumpToTaskSchedule: (projectId: string, task: Task) => void;
  onCreateBoundTask: (
    projectId: string,
    title: string,
    defaultDate: string
  ) => Task;
  onNotify: (message: string) => void;
}

const CATEGORY_META: Record<
  BlueprintCategory,
  { label: string; short: string; symbol: string }
> = {
  revision: { label: '图纸变动', short: '改图', symbol: '◇' },
  modeling: { label: '建模范围', short: '建模', symbol: '□' },
  rendering: { label: '效果图机位', short: '效果图', symbol: '▷' },
  general: { label: '常规任务', short: '常规', symbol: '○' },
};

const FILE_ROLE_LABEL: Record<BlueprintFileRole, string> = {
  drawing: '底图',
  model: '模型',
  render: '渲染',
  other: '资料',
};

function inferCategoryFromTitle(title: string): BlueprintCategory {
  if (/改图|变更|修改|调整|退线|图纸|更新/.test(title)) return 'revision';
  if (/模型|建模|体块|立面|详图|构件|白模|Rhino|SU|3dm|skp/i.test(title)) return 'modeling';
  if (/效果|渲染|视角|机位|人视|鸟瞰|黄昏|灯光|材质|D5|V-Ray|后期/i.test(title)) return 'rendering';
  return 'general';
}

function clampPct(val: number): number {
  return Math.round(Math.min(99, Math.max(1, val)) * 100) / 100;
}

export const BlueprintPlane: React.FC<BlueprintPlaneProps> = ({
  projects,
  activeProjectId,
  selectedTaskId,
  todayIso,
  uiStyle,
  isCompactLayout = false,
  onSwitchToSchedule,
  onChangeActiveProject,
  onUpdateProject,
  onSelectTask,
  onToggleTaskDone,
  onEditTask,
  onJumpToTaskSchedule,
  onCreateBoundTask,
  onNotify,
}) => {
  const isMac = uiStyle === 'macos';
  const isInstrument = uiStyle === 'instrument';
  const isModern = isMac || isInstrument;

  const activeProjects = useMemo(() => projects.filter((p) => !p.archived), [projects]);
  const project = useMemo(
    () =>
      projects.find((p) => p.id === activeProjectId) ??
      activeProjects[0] ??
      projects[0] ??
      null,
    [projects, activeProjectId, activeProjects]
  );

  const sheets = project?.blueprints ?? [];
  const annotations = project?.blueprintAnnotations ?? [];
  const fileRefs = project?.fileRefs ?? [];

  const [activeSheetId, setActiveSheetId] = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(1);
  const [tool, setTool] = useState<BlueprintTool>('pan');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [progressSlice, setProgressSlice] = useState<ProgressSlice>('all');
  const [hideMarkers, setHideMarkers] = useState(false);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [radarFileId, setRadarFileId] = useState<string | null>(null);
  const [showAddFileForm, setShowAddFileForm] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [newFileRole, setNewFileRole] = useState<BlueprintFileRole>('drawing');
  const [newFileVersion, setNewFileVersion] = useState('V1');
  const [newTaskTitleDraft, setNewTaskTitleDraft] = useState('');
  const [labelDraft, setLabelDraft] = useState('');
  const [isSyncingNanoFile, setIsSyncingNanoFile] = useState(false);

  // Asset rendering state
  const [renderedPage, setRenderedPage] = useState<RenderedBlueprintPage | null>(null);
  const [loadingAsset, setLoadingAsset] = useState(false);
  const [missingLocalAsset, setMissingLocalAsset] = useState(false);
  const [isFileDraggingOver, setIsFileDraggingOver] = useState(false);

  // Viewport transform state (pan & zoom)
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [dragDraft, setDragDraft] = useState<{
    id: string;
    patch: Partial<BlueprintAnnotation>;
  } | null>(null);
  const dragDraftRef = useRef<{
    id: string;
    patch: Partial<BlueprintAnnotation>;
  } | null>(null);
  const [draftZone, setDraftZone] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);

  const viewportRef = useRef<HTMLDivElement>(null);
  const sheetSurfaceRef = useRef<HTMLDivElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  const panStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);
  const markerDragRef = useRef<{
    id: string;
    mode: 'move' | 'resize' | 'rotate';
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  // Keep activeSheetId synced with current project's sheets
  const activeSheet: BlueprintSheet | null = useMemo(() => {
    if (sheets.length === 0) return null;
    return sheets.find((s) => s.id === activeSheetId) ?? sheets[0];
  }, [sheets, activeSheetId]);

  useEffect(() => {
    if (activeSheet && activeSheet.id !== activeSheetId) {
      setActiveSheetId(activeSheet.id);
      setPageIndex(1);
    } else if (!activeSheet && activeSheetId !== null) {
      setActiveSheetId(null);
      setPageIndex(1);
    }
  }, [activeSheet, activeSheetId]);

  // Reset selection & zoom when switching project or sheet
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setSelectedAnnotationId(null);
    setRadarFileId(null);
  }, [project?.id, activeSheet?.id]);

  // Render current sheet / PDF page from local IndexedDB
  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    if (!activeSheet) {
      setRenderedPage(null);
      setMissingLocalAsset(false);
      setLoadingAsset(false);
      return;
    }

    setLoadingAsset(true);
    setMissingLocalAsset(false);

    renderBlueprintAssetPage(activeSheet.assetId, pageIndex)
      .then((res) => {
        if (cancelled) {
          if (res?.url) URL.revokeObjectURL(res.url);
          return;
        }
        if (!res) {
          setRenderedPage(null);
          setMissingLocalAsset(true);
        } else {
          createdUrl = res.url;
          setRenderedPage(res);
          setMissingLocalAsset(false);
        }
        setLoadingAsset(false);
      })
      .catch(() => {
        if (!cancelled) {
          setRenderedPage(null);
          setMissingLocalAsset(true);
          setLoadingAsset(false);
        }
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [activeSheet?.assetId, activeSheet?.revision, pageIndex]);

  const tasksById = useMemo(() => {
    const map = new Map<string, Task>();
    (project?.tasks ?? []).forEach((t) => map.set(t.id, t));
    return map;
  }, [project?.tasks]);

  const weekEndIso = useMemo(() => addDays(todayIso, 6), [todayIso]);

  const sheetAnnotations = useMemo(() => {
    if (!activeSheet) return [];
    return annotations
      .filter((a) => a.sheetId === activeSheet.id && (a.pageIndex || 1) === pageIndex)
      .map((a) => (dragDraft && dragDraft.id === a.id ? { ...a, ...dragDraft.patch } : a));
  }, [annotations, activeSheet, pageIndex, dragDraft]);

  const visibleAnnotations = useMemo(() => {
    return sheetAnnotations.filter((ann) => {
      if (categoryFilter !== 'all' && ann.category !== categoryFilter) return false;
      const task = ann.taskId ? tasksById.get(ann.taskId) : undefined;
      if (progressSlice === 'active') {
        if (task?.status === 'done') return false;
      } else if (progressSlice === 'blocked') {
        if (task?.status !== 'blocked') return false;
      } else if (progressSlice === 'this_week') {
        if (!task?.scheduledDate) return false;
        if (task.scheduledDate < todayIso || task.scheduledDate > weekEndIso) return false;
      }
      return true;
    });
  }, [sheetAnnotations, categoryFilter, progressSlice, tasksById, todayIso, weekEndIso]);

  const selectedAnnotation = useMemo(
    () => sheetAnnotations.find((a) => a.id === selectedAnnotationId) ?? null,
    [sheetAnnotations, selectedAnnotationId]
  );

  useEffect(() => {
    setLabelDraft(selectedAnnotation?.label ?? '');
  }, [selectedAnnotation?.id, selectedAnnotation?.label]);

  // Helpers to mutate project blueprint state cleanly
  const updateAnnotations = useCallback(
    (updater: (prev: BlueprintAnnotation[]) => BlueprintAnnotation[]) => {
      if (!project) return;
      onUpdateProject({
        ...project,
        blueprintAnnotations: updater(project.blueprintAnnotations ?? []),
      });
    },
    [project, onUpdateProject]
  );

  const updateSingleAnnotation = useCallback(
    (id: string, patch: Partial<BlueprintAnnotation>) => {
      updateAnnotations((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    },
    [updateAnnotations]
  );

  // Convert client pointer position to normalized sheet percentage (0..100)
  const clientToSheetPct = useCallback((clientX: number, clientY: number) => {
    const el = sheetSurfaceRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: clampPct(((clientX - rect.left) / rect.width) * 100),
      y: clampPct(((clientY - rect.top) / rect.height) * 100),
    };
  }, []);

  // Import a new blueprint sheet (Image or multi-page PDF)
  const handleImportBlueprintFile = async (file: File) => {
    if (!project) return;
    try {
      setLoadingAsset(true);
      const saved = await saveBlueprintAssetFromFile(file);
      const baseName = file.name.replace(/\.[^.]+$/, '').slice(0, 40) || '项目总图';
      const newSheet: BlueprintSheet = {
        id: `bp_${Date.now().toString(36)}`,
        name: baseName,
        assetId: saved.assetId,
        mimeType: saved.mimeType,
        fileName: saved.fileName,
        pageCount: saved.pageCount,
        revision: 1,
        updatedAt: todayIso,
      };
      onUpdateProject({
        ...project,
        blueprints: [...(project.blueprints ?? []), newSheet],
      });
      setActiveSheetId(newSheet.id);
      setPageIndex(1);
      onNotify(
        saved.pageCount > 1
          ? `已导入多页 PDF「${baseName}」（共 ${saved.pageCount} 页）`
          : `已导入总图「${baseName}」`
      );
    } catch {
      onNotify('图纸解析失败，请确认文件为常见图片或未加密 PDF');
      setLoadingAsset(false);
    }
  };

  // Replace current sheet base drawing while preserving 100% of pins, zones & cameras!
  const handleReplaceBaseDrawing = async (file: File) => {
    if (!project || !activeSheet) return;
    try {
      setLoadingAsset(true);
      const saved = await saveBlueprintAssetFromFile(file, activeSheet.assetId);
      const nextRev = (activeSheet.revision || 1) + 1;
      onUpdateProject({
        ...project,
        blueprints: (project.blueprints ?? []).map((s) =>
          s.id === activeSheet.id
            ? {
                ...s,
                mimeType: saved.mimeType,
                fileName: saved.fileName,
                pageCount: saved.pageCount,
                revision: nextRev,
                updatedAt: todayIso,
              }
            : s
        ),
      });
      if (pageIndex > saved.pageCount) setPageIndex(1);
      onNotify(`已更新底图至 V${nextRev}，原有 ${sheetAnnotations.length} 处标注已完整保留`);
    } catch {
      onNotify('替换底图失败，请检查文件格式');
      setLoadingAsset(false);
    }
  };

  const handleLoadSampleMasterPlan = async () => {
    if (!project) return;
    const saved = await saveSampleMasterPlanAsset(project.name);
    const sheetId = `bp_sample_${Date.now().toString(36)}`;
    const newSheet: BlueprintSheet = {
      id: sheetId,
      name: '示例总平面图',
      assetId: saved.assetId,
      mimeType: saved.mimeType,
      fileName: saved.fileName,
      pageCount: 1,
      revision: 1,
      updatedAt: todayIso,
    };

    const existingFileRefs = project.fileRefs ?? [];
    const sampleFileRefs: BlueprintFileRef[] =
      existingFileRefs.length > 0
        ? existingFileRefs
        : [
            {
              id: `ref_dwg_${Date.now().toString(36)}`,
              name: `${project.code}_总平面_V3.dwg`,
              role: 'drawing',
              version: 'V3',
              changed: true,
              note: '西入口雨棚退线调整 1.2m',
            },
            {
              id: `ref_mod_${Date.now().toString(36)}`,
              name: `${project.code}_主楼主体_v04.3dm`,
              role: 'model',
              version: 'v04',
              changed: false,
            },
            {
              id: `ref_ren_${Date.now().toString(36)}`,
              name: `${project.code}_南广场人视.d5a`,
              role: 'render',
              version: 'v02',
              changed: false,
            },
          ];

    const firstTasks = project.tasks.slice(0, 3);
    const sampleAnnotations: BlueprintAnnotation[] = [
      {
        id: `ann_z_${Date.now().toString(36)}`,
        sheetId,
        pageIndex: 1,
        kind: 'zone',
        category: 'revision',
        label: firstTasks[0]?.title || '西入口雨棚图纸修订范围',
        taskId: firstTasks[0]?.id,
        x: 13.5,
        y: 39.5,
        width: 15.5,
        height: 31,
        note: '甲方更新西入口退线，需先按新版底图校核柱网',
        fileRefs: [sampleFileRefs[0].id],
      },
      {
        id: `ann_p_${Date.now().toString(36)}`,
        sheetId,
        pageIndex: 1,
        kind: 'pin',
        category: 'modeling',
        label: firstTasks[1]?.title || '北侧展廊立面深化建模',
        taskId: firstTasks[1]?.id,
        x: 34,
        y: 26.5,
        note: '屋顶格栅与幕墙分格建模',
        fileRefs: [sampleFileRefs[0].id, sampleFileRefs[1]?.id].filter(Boolean),
      },
      {
        id: `ann_c_${Date.now().toString(36)}`,
        sheetId,
        pageIndex: 1,
        kind: 'camera',
        category: 'rendering',
        label: firstTasks[2]?.title || '南入口人视黄昏效果图',
        taskId: firstTasks[2]?.id,
        x: 47.5,
        y: 74,
        angle: 315,
        fov: 62,
        note: '人视 1.6m 机位，重点表现中心水院与东馆关系',
        fileRefs: [sampleFileRefs[1]?.id, sampleFileRefs[2]?.id].filter(Boolean),
      },
    ];

    onUpdateProject({
      ...project,
      blueprints: [...(project.blueprints ?? []), newSheet],
      blueprintAnnotations: [...(project.blueprintAnnotations ?? []), ...sampleAnnotations],
      fileRefs: sampleFileRefs,
    });
    setActiveSheetId(sheetId);
    setPageIndex(1);
    onNotify('已载入示例建筑总图与 3 处预设标注（含改图区、建模点、效果图机位）');
  };

  const handleDeleteSheet = async (sheet: BlueprintSheet) => {
    if (!project) return;
    await deleteBlueprintAsset(sheet.assetId);
    const remainingSheets = (project.blueprints ?? []).filter((s) => s.id !== sheet.id);
    const remainingAnns = (project.blueprintAnnotations ?? []).filter(
      (a) => a.sheetId !== sheet.id
    );
    onUpdateProject({
      ...project,
      blueprints: remainingSheets,
      blueprintAnnotations: remainingAnns,
    });
    setActiveSheetId(remainingSheets[0]?.id ?? null);
    setSelectedAnnotationId(null);
    onNotify(`已移除图纸「${sheet.name}」`);
  };

  // Add lightweight file reference for NanoFile interop & change radar
  const handleAddFileRef = (e: React.FormEvent) => {
    e.preventDefault();
    if (!project || !newFileName.trim()) return;
    const item: BlueprintFileRef = {
      id: `ref_${Date.now().toString(36)}`,
      name: newFileName.trim().slice(0, 120),
      role: newFileRole,
      version: newFileVersion.trim() || undefined,
      changed: false,
    };
    onUpdateProject({
      ...project,
      fileRefs: [...(project.fileRefs ?? []), item],
    });
    setNewFileName('');
    setNewFileVersion('V1');
    setShowAddFileForm(false);
    onNotify(`已登记文件引用「${item.name}」`);
  };

  const handleToggleFileChanged = (fileId: string) => {
    if (!project) return;
    const target = (project.fileRefs ?? []).find((f) => f.id === fileId);
    const nextChanged = target ? !target.changed : false;
    onUpdateProject({
      ...project,
      fileRefs: (project.fileRefs ?? []).map((f) =>
        f.id === fileId ? { ...f, changed: nextChanged } : f
      ),
    });
    if (target && !nextChanged) {
      void ackFileChangeInNanoFile(project, target);
    }
  };

  const handleSyncFromNanoFile = async () => {
    if (!project || isSyncingNanoFile) return;
    setIsSyncingNanoFile(true);
    try {
      const res = await fetchProjectFilesFromNanoFile(project);
      if (!res.ok) {
        onNotify(res.error);
        return;
      }
      const { merged, addedCount, changedCount } = mergeNanoFileRefs(
        project.fileRefs ?? [],
        res.files
      );
      onUpdateProject({
        ...project,
        fileRefs: merged,
      });
      onNotify(
        `已从清匣同步 ${res.files.length} 个文件（新增 ${addedCount}，有变动 ${changedCount}）`
      );
    } finally {
      setIsSyncingNanoFile(false);
    }
  };

  const handleRevealInNanoFile = async (ref: BlueprintFileRef) => {
    if (!project) return;
    const res = await revealFileInNanoFile(project, ref, 'reveal');
    onNotify(res.message);
  };

  const handlePullDrawingFromNanoFile = async (ref: BlueprintFileRef) => {
    if (!project) return;
    const pulled = await pullBlueprintFileFromNanoFile(project, ref);
    if (!pulled) {
      onNotify(`无法从清匣拉取「${ref.name}」，请确认清匣桥接在线`);
      return;
    }
    if (activeSheet) {
      await handleReplaceBaseDrawing(pulled);
    } else {
      await handleImportBlueprintFile(pulled);
    }
  };

  const handleDeleteFileRef = (fileId: string) => {
    if (!project) return;
    if (radarFileId === fileId) setRadarFileId(null);
    onUpdateProject({
      ...project,
      fileRefs: (project.fileRefs ?? []).filter((f) => f.id !== fileId),
      blueprintAnnotations: (project.blueprintAnnotations ?? []).map((a) => ({
        ...a,
        fileRefs: a.fileRefs?.filter((id) => id !== fileId),
      })),
    });
  };

  // Canvas pointer handlers (pan, draw zone, place pin/camera)
  const handleViewportWheel = (e: React.WheelEvent) => {
    if (!activeSheet) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom((prev) => Math.min(4.2, Math.max(0.45, Math.round(prev * factor * 100) / 100)));
  };

  const handleSheetPointerDown = (e: React.PointerEvent) => {
    if (!activeSheet) return;
    // Middle mouse or Pan tool pans the canvas
    if (tool === 'pan' || e.button === 1) {
      e.preventDefault();
      setIsPanning(true);
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        origX: pan.x,
        origY: pan.y,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (e.button !== 0) return;
    const pt = clientToSheetPct(e.clientX, e.clientY);
    if (!pt) return;

    if (tool === 'zone') {
      e.preventDefault();
      setDraftZone({ startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (tool === 'pin' || tool === 'camera') {
      e.preventDefault();
      const newAnn: BlueprintAnnotation = {
        id: `ann_${Date.now().toString(36)}`,
        sheetId: activeSheet.id,
        pageIndex,
        kind: tool === 'camera' ? 'camera' : 'pin',
        category: tool === 'camera' ? 'rendering' : 'general',
        label: tool === 'camera' ? `效果图机位 ${sheetAnnotations.length + 1}` : `标注点 ${sheetAnnotations.length + 1}`,
        x: pt.x,
        y: pt.y,
        ...(tool === 'camera' ? { angle: 315, fov: 62 } : {}),
      };
      updateAnnotations((prev) => [...prev, newAnn]);
      setSelectedAnnotationId(newAnn.id);
      setTool('pan');
    }
  };

  const handleSheetPointerMove = (e: React.PointerEvent) => {
    if (markerDragRef.current) {
      const drag = markerDragRef.current;
      const el = sheetSurfaceRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      let nextPatch: Partial<BlueprintAnnotation> | null = null;
      if (drag.mode === 'move') {
        const dxPct = ((e.clientX - drag.startClientX) / rect.width) * 100;
        const dyPct = ((e.clientY - drag.startClientY) / rect.height) * 100;
        nextPatch = {
          x: clampPct(drag.origX + dxPct),
          y: clampPct(drag.origY + dyPct),
        };
      } else if (drag.mode === 'resize') {
        const dxPct = ((e.clientX - drag.startClientX) / rect.width) * 100;
        const dyPct = ((e.clientY - drag.startClientY) / rect.height) * 100;
        nextPatch = {
          width: Math.round(Math.min(95, Math.max(4, drag.origW + dxPct)) * 100) / 100,
          height: Math.round(Math.min(95, Math.max(4, drag.origH + dyPct)) * 100) / 100,
        };
      } else if (drag.mode === 'rotate') {
        const centerX = rect.left + (drag.origX / 100) * rect.width;
        const centerY = rect.top + (drag.origY / 100) * rect.height;
        const rad = Math.atan2(e.clientY - centerY, e.clientX - centerX);
        const deg = Math.round(((rad * 180) / Math.PI + 360) % 360);
        nextPatch = { angle: deg };
      }

      if (nextPatch) {
        const draft = { id: drag.id, patch: nextPatch };
        dragDraftRef.current = draft;
        setDragDraft(draft);
      }
      return;
    }

    if (isPanning && panStartRef.current) {
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      setPan({ x: panStartRef.current.origX + dx, y: panStartRef.current.origY + dy });
      return;
    }

    if (draftZone) {
      const pt = clientToSheetPct(e.clientX, e.clientY);
      if (pt) {
        setDraftZone((prev) => (prev ? { ...prev, curX: pt.x, curY: pt.y } : null));
      }
    }
  };

  const handleSheetPointerUp = () => {
    if (markerDragRef.current) {
      markerDragRef.current = null;
      const pending = dragDraftRef.current;
      dragDraftRef.current = null;
      setDragDraft(null);
      if (pending) {
        updateSingleAnnotation(pending.id, pending.patch);
      }
      return;
    }
    if (isPanning) {
      setIsPanning(false);
      panStartRef.current = null;
      return;
    }
    if (draftZone && activeSheet) {
      const x = Math.min(draftZone.startX, draftZone.curX);
      const y = Math.min(draftZone.startY, draftZone.curY);
      const w = Math.max(6, Math.abs(draftZone.curX - draftZone.startX));
      const h = Math.max(5, Math.abs(draftZone.curY - draftZone.startY));
      const newZone: BlueprintAnnotation = {
        id: `ann_${Date.now().toString(36)}`,
        sheetId: activeSheet.id,
        pageIndex,
        kind: 'zone',
        category: 'revision',
        label: `图纸变动区域 ${sheetAnnotations.length + 1}`,
        x: clampPct(x),
        y: clampPct(y),
        width: Math.round(Math.min(100 - x, w) * 100) / 100,
        height: Math.round(Math.min(100 - y, h) * 100) / 100,
      };
      updateAnnotations((prev) => [...prev, newZone]);
      setSelectedAnnotationId(newZone.id);
      setDraftZone(null);
      setTool('pan');
    }
  };

  // Accept task drop from LeftWorkspace OR file drop onto blueprint canvas!
  const handleCanvasDragOver = (e: React.DragEvent) => {
    if (
      e.dataTransfer.types.includes('application/helix-task') ||
      e.dataTransfer.types.includes('Files')
    ) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (e.dataTransfer.types.includes('Files')) {
        setIsFileDraggingOver(true);
      }
    }
  };

  const handleCanvasDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsFileDraggingOver(false);

    // 1. Dropped an image or PDF file directly from OS
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile && (droppedFile.type.startsWith('image/') || droppedFile.type === 'application/pdf' || droppedFile.name.toLowerCase().endsWith('.pdf'))) {
      void handleImportBlueprintFile(droppedFile);
      return;
    }

    // 2. Dropped a task from LeftWorkspace -> instant bound pin!
    if (!project || !activeSheet) return;
    if (!e.dataTransfer.types.includes('application/helix-task')) return;
    try {
      const payload = JSON.parse(e.dataTransfer.getData('application/helix-task')) as {
        projectId?: string;
        taskId?: string;
      };
      if (!payload.taskId) return;
      if (payload.projectId && payload.projectId !== project.id) {
        onNotify('该任务属于其他项目，请先切换到对应项目的总图');
        return;
      }
      const task = tasksById.get(payload.taskId);
      if (!task) return;
      const pt = clientToSheetPct(e.clientX, e.clientY) ?? { x: 50, y: 50 };
      const category = inferCategoryFromTitle(task.title);
      const kind = category === 'rendering' ? 'camera' : 'pin';
      const newAnn: BlueprintAnnotation = {
        id: `ann_${Date.now().toString(36)}`,
        sheetId: activeSheet.id,
        pageIndex,
        kind,
        category,
        label: task.title,
        taskId: task.id,
        x: pt.x,
        y: pt.y,
        ...(kind === 'camera' ? { angle: 315, fov: 62 } : {}),
      };
      updateAnnotations((prev) => [...prev, newAnn]);
      setSelectedAnnotationId(newAnn.id);
      onNotify(`已将任务「${task.title}」标注到总图`);
    } catch {
      // Ignore malformed drop
    }
  };

  const startMarkerDrag = (
    e: React.PointerEvent,
    ann: BlueprintAnnotation,
    mode: 'move' | 'resize' | 'rotate'
  ) => {
    e.stopPropagation();
    e.preventDefault();
    setSelectedAnnotationId(ann.id);
    if (project && ann.taskId) {
      onSelectTask(project.id, ann.taskId);
    }
    markerDragRef.current = {
      id: ann.id,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: ann.x,
      origY: ann.y,
      origW: ann.width ?? 16,
      origH: ann.height ?? 12,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const radarAffectedIds = useMemo(() => {
    if (!radarFileId) return new Set<string>();
    return new Set(
      visibleAnnotations
        .filter((a) => a.fileRefs?.includes(radarFileId))
        .map((a) => a.id)
    );
  }, [radarFileId, visibleAnnotations]);

  const activeRadarFile = useMemo(
    () => fileRefs.find((f) => f.id === radarFileId) ?? null,
    [fileRefs, radarFileId]
  );

  const selectedTask =
    selectedAnnotation?.taskId ? tasksById.get(selectedAnnotation.taskId) ?? null : null;

  const accentVermilion = isModern ? '#C44536' : '#D93829';

  return (
    <section
      className={`flex-1 min-w-0 lg:min-w-[320px] h-full flex flex-col select-none transition-colors duration-200 ${
        isInstrument
          ? 'bg-[#FFFFFF] dark:bg-[#151516] instrument-dot-grid'
          : isMac
          ? 'bg-[#FFFFFF] dark:bg-[#161617]'
          : 'bg-[#FFFFFF] dark:bg-[#161618]'
      }`}
      aria-label="项目总图工作平面"
    >
      {/* Hidden file inputs */}
      <input
        ref={importInputRef}
        type="file"
        accept="image/*,application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportBlueprintFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/*,application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleReplaceBaseDrawing(f);
          e.target.value = '';
        }}
      />

      {/* Row 1: Unified Top Plane Header (h-11) */}
      <header
        className={`h-11 px-3 sm:px-5 border-b flex items-center justify-between gap-2 shrink-0 ${
          isInstrument
            ? 'border-black/[0.06] dark:border-white/[0.07] bg-white/78 dark:bg-[#18181B]/82 backdrop-blur-xl shadow-[inset_0_-1px_0_rgba(255,255,255,0.65)] dark:shadow-[inset_0_-1px_0_rgba(255,255,255,0.03)]'
            : isMac
            ? 'border-neutral-200/80 dark:border-white/[0.07] bg-[#FFFFFF] dark:bg-[#19191B]'
            : 'border-black/[0.06] dark:border-white/[0.07]'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {/* Plane Mode Switcher: Schedule | Blueprint */}
          <div className="inline-flex p-0.5 bg-black/[0.045] dark:bg-white/[0.07] rounded-lg shrink-0">
            <button
              type="button"
              onClick={onSwitchToSchedule}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <CalendarDays strokeWidth={1.7} className="w-3.5 h-3.5" />
              日程
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)] cursor-default whitespace-nowrap"
            >
              <Compass strokeWidth={1.7} className="w-3.5 h-3.5" />
              总图
            </button>
          </div>

          {/* Active Project Selector */}
          {project && (
            <select
              value={project.id}
              onChange={(e) => onChangeActiveProject(e.target.value)}
              aria-label="切换总图所属项目"
              className="max-w-[155px] sm:max-w-[230px] px-2 py-1 text-xs font-medium bg-black/[0.035] dark:bg-white/[0.06] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] text-neutral-800 dark:text-neutral-100 rounded-lg border border-transparent focus:outline-none truncate cursor-pointer"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.name}
                  {p.archived ? '（已归档）' : ''}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Right Header Actions: Import / Replace Base Drawing */}
        <div className="flex items-center gap-1.5 shrink-0">
          {isCompactLayout && <PWAInstallControl uiStyle={uiStyle} variant="compact" />}
          {activeSheet && (
            <button
              type="button"
              onClick={() => replaceInputRef.current?.click()}
              title="替换当前图纸的新版底图（图片或 PDF），所有已标注的点位/区域/机位将原地保留"
              className="inline-flex items-center gap-1 px-2 py-1 text-xs text-neutral-600 dark:text-neutral-300 bg-black/[0.04] dark:bg-white/[0.065] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw strokeWidth={1.7} className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">换底图 V{activeSheet.revision}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            title="导入新的平面图、白模截图或多页 PDF"
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium cursor-pointer whitespace-nowrap ${getPrimaryBtnClass(
              uiStyle
            )}`}
          >
            <FileUp strokeWidth={1.75} className="w-3.5 h-3.5" />
            <span>{sheets.length > 0 ? '新增图纸' : '导入图纸 / PDF'}</span>
          </button>
        </div>
      </header>

      {/* Row 2: Sheet Tabs + Precision Drafting Tools + Filters (h-9) */}
      <div
        className={`px-3 sm:px-5 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 ${
          isInstrument
            ? 'border-black/[0.055] dark:border-white/[0.06] bg-white/65 dark:bg-[#161618]/72 backdrop-blur-md'
            : isMac
            ? 'border-neutral-200/70 dark:border-white/[0.06] bg-[#FAFAFB] dark:bg-[#161617]'
            : 'border-black/[0.05] dark:border-white/[0.06] bg-[#FAFAFB] dark:bg-[#141416]'
        }`}
      >
        {/* Left: Tools */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {(
            [
              { key: 'pan', label: '浏览', icon: Hand, title: '拖动画布与调整已有标注' },
              { key: 'pin', label: '打点', icon: MapPin, title: '点击总图落点标注任务' },
              {
                key: 'zone',
                label: '区域框',
                icon: SquareDashed,
                title: '拖拽画框标出改图范围或建模分区',
              },
              {
                key: 'camera',
                label: '机位',
                icon: Camera,
                title: '点击放置效果图视角机位（可拖拽旋转方向）',
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tool === t.key;
            return (
              <button
                key={t.key}
                type="button"
                disabled={!activeSheet}
                onClick={() => setTool(t.key)}
                title={t.title}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-md transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 ${
                  active
                    ? 'bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] font-medium'
                    : 'text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                }`}
              >
                <Icon strokeWidth={1.75} className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}

          <span className="mx-1 h-3.5 w-px bg-black/[0.08] dark:bg-white/[0.1] shrink-0" />

          {/* Category Layer Filter */}
          {(
            [
              { key: 'all', label: '全图层' },
              { key: 'revision', label: '◇ 改图' },
              { key: 'modeling', label: '□ 建模' },
              { key: 'rendering', label: '▷ 效果图' },
            ] as const
          ).map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setCategoryFilter(f.key)}
              className={`px-2 py-0.5 text-[11px] rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                categoryFilter === f.key
                  ? 'bg-black/[0.075] dark:bg-white/[0.13] text-neutral-950 dark:text-white font-medium'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Right: Progress slice + PDF page switcher + Zoom */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex p-0.5 bg-black/[0.04] dark:bg-white/[0.06] rounded-md">
            {(
              [
                { key: 'all', label: '全部' },
                { key: 'active', label: '未完' },
                { key: 'this_week', label: '本周' },
                { key: 'blocked', label: '卡点' },
              ] as const
            ).map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setProgressSlice(s.key)}
                className={`px-1.5 py-0.5 text-[10.5px] rounded transition-colors cursor-pointer whitespace-nowrap ${
                  progressSlice === s.key
                    ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                    : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {activeSheet && (renderedPage?.pageCount ?? activeSheet.pageCount) > 1 && (
            <div className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded-md bg-black/[0.04] dark:bg-white/[0.07] font-mono text-[10.5px]">
              <button
                type="button"
                disabled={pageIndex <= 1}
                onClick={() => setPageIndex((p) => Math.max(1, p - 1))}
                className="p-0.5 text-neutral-500 hover:text-neutral-900 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                aria-label="上一页"
              >
                <ChevronLeft className="w-3 h-3" />
              </button>
              <span className="px-1 tabular-nums">
                {pageIndex}/{renderedPage?.pageCount ?? activeSheet.pageCount}
              </span>
              <button
                type="button"
                disabled={pageIndex >= (renderedPage?.pageCount ?? activeSheet.pageCount)}
                onClick={() =>
                  setPageIndex((p) =>
                    Math.min(renderedPage?.pageCount ?? activeSheet.pageCount, p + 1)
                  )
                }
                className="p-0.5 text-neutral-500 hover:text-neutral-900 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                aria-label="下一页"
              >
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          )}

          {activeSheet && (
            <div className="hidden sm:inline-flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => setHideMarkers((h) => !h)}
                title={hideMarkers ? '显示标注' : '暂时隐藏标注（纯看图）'}
                className={`p-1 rounded-md transition-colors cursor-pointer ${
                  hideMarkers
                    ? 'bg-black/[0.08] dark:bg-white/[0.14] text-neutral-900 dark:text-white'
                    : 'text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                }`}
              >
                {hideMarkers ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.45, Math.round((z - 0.2) * 100) / 100))}
                title="缩小"
                className="p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 rounded-md cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-[10.5px] text-neutral-500 w-9 text-center tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(4.2, Math.round((z + 0.2) * 100) / 100))}
                title="放大"
                className="p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 rounded-md cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                title="重置视角"
                className="p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 rounded-md cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Sheet Selector Tabs & NanoFile Lightweight File Radar Strip */}
      {activeSheet && (
        <div className="px-3 sm:px-5 py-1.5 border-b border-black/[0.05] dark:border-white/[0.06] bg-neutral-50/75 dark:bg-[#171719] flex flex-wrap items-center justify-between gap-2 shrink-0">
          {/* Multi-sheet tabs */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {sheets.map((s) => {
              const isCurrent = s.id === activeSheet.id;
              return (
                <div
                  key={s.id}
                  className={`group inline-flex items-center gap-1 pl-2 pr-1 py-0.5 text-[11px] rounded-md border transition-colors whitespace-nowrap ${
                    isCurrent
                      ? 'bg-white dark:bg-[#252528] border-black/[0.12] dark:border-white/[0.14] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
                      : 'border-transparent text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSheetId(s.id);
                      setPageIndex(1);
                    }}
                    className="cursor-pointer inline-flex items-center gap-1"
                  >
                    <span>{s.name}</span>
                    <span className="font-mono text-[9.5px] text-neutral-400">
                      V{s.revision}
                    </span>
                    {s.pageCount > 1 && (
                      <span className="font-mono text-[9px] text-neutral-400">
                        · {s.pageCount}P
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSheet(s)}
                    title="移除此图纸"
                    className="p-0.5 text-neutral-400 hover:text-[#C44536] opacity-60 group-hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* File Radar Strip (NanoFile Interop) */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <span className="inline-flex items-center gap-1 text-[10.5px] text-neutral-400 dark:text-neutral-500 whitespace-nowrap shrink-0">
              <FileCode2 className="w-3 h-3" />
              文件雷达
            </span>
            {fileRefs.map((ref) => {
              const isRadar = radarFileId === ref.id;
              const linkedCount = sheetAnnotations.filter((a) =>
                a.fileRefs?.includes(ref.id)
              ).length;
              return (
                <div
                  key={ref.id}
                  onMouseEnter={() => setRadarFileId(ref.id)}
                  onMouseLeave={() => setRadarFileId((prev) => (prev === ref.id ? null : prev))}
                  className={`inline-flex items-center gap-1 pl-1.5 pr-1 py-0.5 text-[10.5px] rounded-md border transition-all whitespace-nowrap ${
                    isRadar
                      ? 'bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] border-transparent'
                      : ref.changed
                      ? 'bg-[#C44536]/[0.07] dark:bg-[#DC685A]/[0.14] border-[#C44536]/30 text-neutral-800 dark:text-neutral-100'
                      : 'bg-white dark:bg-[#222225] border-black/[0.08] dark:border-white/[0.1] text-neutral-600 dark:text-neutral-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleToggleFileChanged(ref.id)}
                    title={ref.changed ? '当前已标为「有变动」· 点击取消' : '点击标记此文件「有变动」'}
                    className={`w-2 h-2 rounded-full shrink-0 cursor-pointer transition-colors ${
                      ref.changed
                        ? 'bg-[#C44536] dark:bg-[#DC685A]'
                        : isRadar
                        ? 'bg-white/40 dark:bg-black/30'
                        : 'bg-neutral-300 dark:bg-neutral-600 hover:bg-[#C44536]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setRadarFileId((prev) => (prev === ref.id ? null : ref.id))}
                    className="cursor-pointer inline-flex items-center gap-1"
                    title={`${FILE_ROLE_LABEL[ref.role]} · ${ref.name}${
                      ref.changed ? '（有变动）' : ''
                    } · 关联 ${linkedCount} 处总图标注`}
                  >
                    <span className="opacity-65">{FILE_ROLE_LABEL[ref.role]}</span>
                    <span className="font-mono max-w-[110px] truncate">{ref.name}</span>
                    {linkedCount > 0 && (
                      <span className="font-mono text-[9.5px] opacity-70">({linkedCount})</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRevealInNanoFile(ref)}
                    title="在清匣（NanoFile）中定位此文件（未启动时自动复制文件名）"
                    className="p-0.5 opacity-55 hover:opacity-100 cursor-pointer"
                  >
                    <ExternalLink className="w-2.5 h-2.5" />
                  </button>
                  {ref.role === 'drawing' &&
                    ref.changed &&
                    /\.(pdf|png|jpe?g|webp|svg)$/i.test(ref.name) && (
                      <button
                        type="button"
                        onClick={() => void handlePullDrawingFromNanoFile(ref)}
                        title="直接从清匣拉取此新版图纸并原地替换当前底图（保留所有标注）"
                        className="px-1 py-0.25 text-[9.5px] rounded bg-[#C44536] text-white hover:opacity-90 cursor-pointer"
                      >
                        换底图
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => handleDeleteFileRef(ref.id)}
                    title="移除文件引用"
                    className="p-0.5 opacity-45 hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              disabled={isSyncingNanoFile}
              onClick={() => void handleSyncFromNanoFile()}
              title="从本机清匣（NanoFile）同步该项目文件索引与变动状态"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10.5px] text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 bg-black/[0.04] dark:bg-white/[0.07] rounded-md cursor-pointer whitespace-nowrap disabled:opacity-45"
            >
              <RefreshCw className={`w-2.5 h-2.5 ${isSyncingNanoFile ? 'animate-spin' : ''}`} />
              同步清匣
            </button>

            {!showAddFileForm ? (
              <button
                type="button"
                onClick={() => setShowAddFileForm(true)}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10.5px] text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 bg-black/[0.04] dark:bg-white/[0.07] rounded-md cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3 h-3" />
                文件引用
              </button>
            ) : (
              <form
                onSubmit={handleAddFileRef}
                className="inline-flex items-center gap-1 bg-white dark:bg-[#242427] border border-black/[0.12] dark:border-white/[0.14] rounded-md px-1.5 py-0.5"
              >
                <select
                  value={newFileRole}
                  onChange={(e) => setNewFileRole(e.target.value as BlueprintFileRole)}
                  className="text-[10.5px] bg-transparent focus:outline-none text-neutral-600 dark:text-neutral-300"
                >
                  <option value="drawing">底图</option>
                  <option value="model">模型</option>
                  <option value="render">渲染</option>
                  <option value="other">资料</option>
                </select>
                <input
                  type="text"
                  autoFocus
                  value={newFileName}
                  onChange={(e) => setNewFileName(e.target.value)}
                  placeholder="如 总平_V3.dwg"
                  className="w-28 text-[11px] bg-transparent focus:outline-none font-mono"
                />
                <button
                  type="submit"
                  className="p-0.5 text-neutral-800 dark:text-neutral-100 hover:bg-black/[0.06] rounded cursor-pointer"
                  title="确认添加"
                >
                  <Check className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddFileForm(false)}
                  className="p-0.5 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Main Interactive Blueprint Viewport */}
      <div
        ref={viewportRef}
        onWheel={handleViewportWheel}
        onDragOver={handleCanvasDragOver}
        onDragLeave={() => setIsFileDraggingOver(false)}
        onDrop={handleCanvasDrop}
        className={`relative flex-1 min-h-0 overflow-hidden flex items-center justify-center ${
          isFileDraggingOver
            ? 'ring-2 ring-inset ring-neutral-900 dark:ring-neutral-100 bg-black/[0.03] dark:bg-white/[0.04]'
            : ''
        } ${
          tool === 'pan'
            ? isPanning
              ? 'cursor-grabbing'
              : 'cursor-grab'
            : 'cursor-crosshair'
        }`}
      >
        {!activeSheet ? (
          /* Clean Architectural Empty State */
          <div className="max-w-md mx-auto p-6 sm:p-8 text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-2xl border border-black/[0.09] dark:border-white/[0.12] bg-neutral-50 dark:bg-white/[0.04] flex items-center justify-center text-neutral-700 dark:text-neutral-200">
              <Compass strokeWidth={1.5} className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                {project ? `「${project.name}」尚未导入总图` : '项目总图工作平面'}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                导入平面图、白模视图或多页 PDF 后，可直接在图纸上标出
                <span className="text-neutral-800 dark:text-neutral-200 font-medium">
                  {' '}图纸变动区域、建模点位与效果图机位
                </span>
                ，也可直接把左侧项目任务拖入图纸落点。
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium cursor-pointer ${getPrimaryBtnClass(
                  uiStyle
                )}`}
              >
                <FileUp strokeWidth={1.75} className="w-3.5 h-3.5" />
                导入图片或 PDF 图纸
              </button>
              <button
                type="button"
                onClick={() => void handleLoadSampleMasterPlan()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs text-neutral-700 dark:text-neutral-200 bg-black/[0.045] dark:bg-white/[0.08] hover:bg-black/[0.08] dark:hover:bg-white/[0.13] rounded-xl transition-colors cursor-pointer"
              >
                载入示例总图体验
              </button>
            </div>
            <p className="text-[11px] text-neutral-400 dark:text-neutral-500">
              支持拖拽 PNG / JPG / WebP / 多页 PDF 至此区域 · 底图存本机高速缓存，标注与任务实时云同步
            </p>
          </div>
        ) : (
          /* Interactive Pan/Zoom Architectural Sheet Surface */
          <div
            onPointerDown={handleSheetPointerDown}
            onPointerMove={handleSheetPointerMove}
            onPointerUp={handleSheetPointerUp}
            onDoubleClick={() => {
              if (tool === 'pan') {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }
            }}
            className="w-full h-full flex items-center justify-center p-4 sm:p-8"
          >
            <div
              ref={sheetSurfaceRef}
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                transformOrigin: 'center center',
              }}
              className="relative max-w-full max-h-full shadow-[0_14px_44px_-12px_rgba(0,0,0,0.16)] dark:shadow-[0_18px_52px_-12px_rgba(0,0,0,0.65)] border border-black/[0.1] dark:border-white/[0.14] bg-white rounded-sm transition-transform duration-75 ease-out"
            >
              {loadingAsset && !renderedPage && (
                <div className="w-[min(76vw,780px)] h-[min(56vh,500px)] flex items-center justify-center text-xs font-mono text-neutral-400">
                  正在高清渲染图纸…
                </div>
              )}

              {missingLocalAsset && !loadingAsset && (
                <div className="w-[min(78vw,820px)] h-[min(58vh,520px)] bg-[#FAFAFB] relative flex flex-col items-center justify-center p-6 text-center">
                  <p className="text-xs font-medium text-neutral-800">
                    本机尚未缓存底图「{activeSheet.fileName}」
                  </p>
                  <p className="mt-1 text-[11px] text-neutral-500 max-w-xs">
                    云端已同步该图纸的 {sheetAnnotations.length} 处标注与任务坐标。点击下方导入同底图文件即可精准对齐。
                  </p>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      replaceInputRef.current?.click();
                    }}
                    className={`mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer ${getPrimaryBtnClass(
                      uiStyle
                    )}`}
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    导入本地底图对齐
                  </button>
                </div>
              )}

              {renderedPage && (
                <img
                  src={renderedPage.url}
                  alt={activeSheet.name}
                  draggable={false}
                  className="block max-w-[min(86vw,1080px)] max-h-[calc(100dvh-250px)] w-auto h-auto object-contain pointer-events-none select-none"
                />
              )}

              {/* SVG Precision Overlay Layer (Zones, Camera Cones, Radar Lines, Draft Zone) */}
              {!hideMarkers && (
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
                >
                  <defs>
                    <pattern
                      id="helix-rev-hatch"
                      width="2.2"
                      height="2.2"
                      patternUnits="userSpaceOnUse"
                      patternTransform="rotate(45)"
                    >
                      <line
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="2.2"
                        stroke="#18181B"
                        strokeOpacity="0.22"
                        strokeWidth="0.35"
                      />
                    </pattern>
                    <pattern
                      id="helix-blocked-hatch"
                      width="2.2"
                      height="2.2"
                      patternUnits="userSpaceOnUse"
                      patternTransform="rotate(45)"
                    >
                      <line
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="2.2"
                        stroke={accentVermilion}
                        strokeOpacity="0.35"
                        strokeWidth="0.4"
                      />
                    </pattern>
                  </defs>

                  {/* File Radar Locking Lines from Top Edge to Affected Annotations */}
                  {radarFileId &&
                    visibleAnnotations
                      .filter((a) => radarAffectedIds.has(a.id))
                      .map((a) => {
                        const targetX = a.kind === 'zone' ? a.x + (a.width ?? 14) / 2 : a.x;
                        const targetY = a.kind === 'zone' ? a.y + (a.height ?? 10) / 2 : a.y;
                        return (
                          <g key={`radar-${a.id}`}>
                            <line
                              x1="50"
                              y1="0"
                              x2={targetX}
                              y2={targetY}
                              stroke={activeRadarFile?.changed ? accentVermilion : '#18181B'}
                              strokeWidth="0.28"
                              strokeDasharray="1.1 0.8"
                              strokeOpacity="0.82"
                            />
                            <circle
                              cx={targetX}
                              cy={targetY}
                              r="1.1"
                              fill="none"
                              stroke={activeRadarFile?.changed ? accentVermilion : '#18181B'}
                              strokeWidth="0.28"
                            />
                          </g>
                        );
                      })}

                  {/* Camera View Cones */}
                  {visibleAnnotations
                    .filter((a) => a.kind === 'camera')
                    .map((a) => {
                      const task = a.taskId ? tasksById.get(a.taskId) : undefined;
                      const isBlocked = task?.status === 'blocked';
                      const isDone = task?.status === 'done';
                      const isSelected = selectedAnnotationId === a.id || (Boolean(selectedTaskId) && a.taskId === selectedTaskId);
                      const dimmed = radarFileId !== null && !radarAffectedIds.has(a.id);
                      const angleRad = ((a.angle ?? 315) * Math.PI) / 180;
                      const halfFov = (((a.fov ?? 62) / 2) * Math.PI) / 180;
                      const radius = 11.5;
                      const x1 = a.x + Math.cos(angleRad - halfFov) * radius;
                      const y1 = a.y + Math.sin(angleRad - halfFov) * radius;
                      const x2 = a.x + Math.cos(angleRad + halfFov) * radius;
                      const y2 = a.y + Math.sin(angleRad + halfFov) * radius;
                      const strokeColor = isBlocked
                        ? accentVermilion
                        : isDone
                        ? '#A1A1AA'
                        : '#18181B';
                      return (
                        <g key={`cone-${a.id}`} opacity={dimmed ? 0.18 : isDone ? 0.45 : 0.92}>
                          <path
                            d={`M ${a.x} ${a.y} L ${x1} ${y1} A ${radius} ${radius} 0 0 1 ${x2} ${y2} Z`}
                            fill={strokeColor}
                            fillOpacity={isSelected ? 0.16 : 0.08}
                            stroke={strokeColor}
                            strokeWidth={isSelected ? 0.35 : 0.22}
                            strokeDasharray="0.9 0.6"
                          />
                        </g>
                      );
                    })}

                  {/* Draft Zone while drawing */}
                  {draftZone && (
                    <rect
                      x={Math.min(draftZone.startX, draftZone.curX)}
                      y={Math.min(draftZone.startY, draftZone.curY)}
                      width={Math.abs(draftZone.curX - draftZone.startX)}
                      height={Math.abs(draftZone.curY - draftZone.startY)}
                      fill="url(#helix-rev-hatch)"
                      stroke="#18181B"
                      strokeWidth="0.3"
                      strokeDasharray="1.2 0.8"
                    />
                  )}
                </svg>
              )}

              {/* Interactive HTML Marker Layer (Zones, Pins, Cameras) */}
              {!hideMarkers &&
                visibleAnnotations.map((ann, idx) => {
                  const task = ann.taskId ? tasksById.get(ann.taskId) : undefined;
                  const isBlocked = task?.status === 'blocked';
                  const isDone = task?.status === 'done';
                  const isInProgress = task?.status === 'in_progress';
                  const isSelected =
                    selectedAnnotationId === ann.id ||
                    (Boolean(selectedTaskId) && ann.taskId === selectedTaskId);
                  const isRadarHit = radarFileId !== null && radarAffectedIds.has(ann.id);
                  const dimmed = radarFileId !== null && !isRadarHit;
                  const hasChangedFile = Boolean(
                    ann.fileRefs?.some((fid) => fileRefs.find((f) => f.id === fid)?.changed)
                  );
                  const displayIndex = String(idx + 1).padStart(2, '0');

                  if (ann.kind === 'zone') {
                    const isRevision = ann.category === 'revision';
                    return (
                      <div
                        key={ann.id}
                        style={{
                          left: `${ann.x}%`,
                          top: `${ann.y}%`,
                          width: `${ann.width ?? 16}%`,
                          height: `${ann.height ?? 12}%`,
                        }}
                        onPointerDown={(e) => startMarkerDrag(e, ann, 'move')}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedAnnotationId(ann.id);
                        }}
                        className={`group absolute transition-opacity cursor-move ${
                          dimmed ? 'opacity-20' : isDone ? 'opacity-50' : 'opacity-100'
                        }`}
                      >
                        <div
                          className={`w-full h-full relative rounded-[2px] ${
                            isBlocked || hasChangedFile
                              ? 'border-[1.5px] border-[#C44536] bg-[#C44536]/[0.08]'
                              : isSelected
                              ? 'border-[1.5px] border-neutral-950 bg-neutral-900/[0.08]'
                              : 'border border-neutral-800/80 bg-neutral-900/[0.045]'
                          } ${isRevision ? 'border-dashed' : 'border-solid'}`}
                        >
                          {/* Corner Index Badge */}
                          <span
                            className={`absolute -top-2.5 left-1 inline-flex items-center gap-1 px-1.5 py-0.5 text-[9.5px] font-mono leading-none rounded shadow-sm whitespace-nowrap ${
                              isBlocked || hasChangedFile
                                ? 'bg-[#C44536] text-white'
                                : 'bg-[#18181B] text-white'
                            }`}
                          >
                            <span>{CATEGORY_META[ann.category].symbol}</span>
                            <span>{displayIndex}</span>
                            <span className="max-w-[96px] truncate font-sans">
                              {task?.title || ann.label}
                            </span>
                          </span>

                          {/* Bottom-right resize handle */}
                          <span
                            onPointerDown={(e) => startMarkerDrag(e, ann, 'resize')}
                            title="拖拽调整区域大小"
                            className="absolute -right-1.5 -bottom-1.5 w-3 h-3 rounded-[2px] bg-white border border-neutral-900 cursor-nwse-resize opacity-0 group-hover:opacity-100 transition-opacity"
                          />
                        </div>
                      </div>
                    );
                  }

                  if (ann.kind === 'camera') {
                    const angleRad = ((ann.angle ?? 315) * Math.PI) / 180;
                    const tipOffsetX = Math.cos(angleRad) * 42;
                    const tipOffsetY = Math.sin(angleRad) * 42;

                    return (
                      <div
                        key={ann.id}
                        style={{ left: `${ann.x}%`, top: `${ann.y}%` }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 transition-opacity ${
                          dimmed ? 'opacity-20' : isDone ? 'opacity-50' : 'opacity-100'
                        }`}
                      >
                        <button
                          type="button"
                          onPointerDown={(e) => startMarkerDrag(e, ann, 'move')}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedAnnotationId(ann.id);
                          }}
                          title={`${task?.title || ann.label}（拖拽移动 · 拖拉前方小圆点调视角方向）`}
                          className={`relative w-7 h-7 rounded-full flex items-center justify-center border shadow-md cursor-move transition-transform ${
                            isBlocked || hasChangedFile
                              ? 'bg-[#C44536] border-white text-white'
                              : isSelected
                              ? 'bg-[#18181B] border-white text-white scale-110 ring-2 ring-neutral-900/25'
                              : 'bg-white border-neutral-900 text-neutral-900 hover:scale-105'
                          }`}
                        >
                          <Camera strokeWidth={1.9} className="w-3.5 h-3.5" />
                          <span className="absolute -top-1.5 -right-2 px-1 py-0 text-[8.5px] font-mono rounded bg-neutral-900 text-white leading-[13px]">
                            {displayIndex}
                          </span>
                        </button>

                        {/* Aim rotation handle */}
                        {isSelected && (
                          <button
                            type="button"
                            onPointerDown={(e) => startMarkerDrag(e, ann, 'rotate')}
                            style={{
                              transform: `translate(${tipOffsetX}px, ${tipOffsetY}px)`,
                            }}
                            title="拖拽旋转效果图视角方向"
                            className="absolute top-1/2 left-1/2 -ml-2 -mt-2 w-4 h-4 rounded-full bg-white border-2 border-[#18181B] shadow cursor-grab active:cursor-grabbing flex items-center justify-center"
                          >
                            <span className="w-1 h-1 rounded-full bg-[#C44536]" />
                          </button>
                        )}
                      </div>
                    );
                  }

                  // Standard Pin (Shape reflects category: diamond=revision, square=modeling, circle=general)
                  const isDiamond = ann.category === 'revision';
                  const isSquare = ann.category === 'modeling';

                  return (
                    <div
                      key={ann.id}
                      style={{ left: `${ann.x}%`, top: `${ann.y}%` }}
                      className={`group absolute -translate-x-1/2 -translate-y-1/2 transition-opacity ${
                        dimmed ? 'opacity-20' : isDone ? 'opacity-55' : 'opacity-100'
                      }`}
                    >
                      <button
                        type="button"
                        onPointerDown={(e) => startMarkerDrag(e, ann, 'move')}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedAnnotationId(ann.id);
                        }}
                        title={task?.title || ann.label}
                        className={`relative w-6 h-6 flex items-center justify-center font-mono text-[10px] font-semibold shadow-md border cursor-move transition-transform ${
                          isDiamond
                            ? 'rotate-45 rounded-[3px]'
                            : isSquare
                            ? 'rounded-[4px]'
                            : 'rounded-full'
                        } ${
                          isBlocked || hasChangedFile
                            ? 'bg-[#C44536] border-white text-white'
                            : isDone
                            ? 'bg-neutral-200 border-neutral-500 text-neutral-600'
                            : isInProgress || isSelected
                            ? 'bg-[#18181B] border-white text-white'
                            : 'bg-white border-neutral-900 text-neutral-900'
                        } ${isSelected ? 'scale-115 ring-2 ring-neutral-900/30' : 'hover:scale-110'}`}
                      >
                        <span className={isDiamond ? '-rotate-45' : ''}>
                          {isDone ? '✓' : displayIndex}
                        </span>
                      </button>

                      {/* Floating crisp label on hover or select */}
                      <div
                        className={`pointer-events-none absolute left-1/2 -translate-x-1/2 top-full mt-1 px-1.5 py-0.5 rounded bg-[#18181B]/92 text-white text-[10px] whitespace-nowrap shadow transition-opacity ${
                          isSelected || isRadarHit
                            ? 'opacity-100'
                            : 'opacity-0 group-hover:opacity-100'
                        }`}
                      >
                        {task?.title || ann.label}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* Active Radar Banner */}
        {activeRadarFile && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-xl bg-[#18181B]/92 text-white text-[11px] shadow-lg flex items-center gap-2 backdrop-blur-md">
            <span
              className={`w-2 h-2 rounded-full ${
                activeRadarFile.changed ? 'bg-[#DC685A]' : 'bg-neutral-400'
              }`}
            />
            <span className="font-mono">{activeRadarFile.name}</span>
            <span className="opacity-75">
              {activeRadarFile.changed ? '有变动 · ' : ''}锁定当前页{' '}
              <strong className="font-mono">{radarAffectedIds.size}</strong> 处总图标注
            </span>
          </div>
        )}

        {/* Tool Hint Toast in Drawing Modes */}
        {activeSheet && tool !== 'pan' && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-lg bg-[#18181B]/90 text-white text-[11px] shadow">
            {tool === 'pin' && '点击图纸任意位置落点标注'}
            {tool === 'zone' && '在图纸上按住并拖拽框选改图或建模区域'}
            {tool === 'camera' && '点击图纸放置效果图机位（之后可拖拽调整镜头方向）'}
          </div>
        )}
      </div>

      {/* Bottom Architectural Leader Callout Dock (appears when an annotation is selected) */}
      {selectedAnnotation && project && (
        <div
          className={`shrink-0 border-t px-3 sm:px-5 py-3 space-y-2.5 ${
            isInstrument
              ? 'border-black/[0.08] dark:border-white/[0.1] bg-white/92 dark:bg-[#1A1A1D]/92 backdrop-blur-2xl'
              : 'border-black/[0.08] dark:border-white/[0.1] bg-[#FAFAFB] dark:bg-[#19191C]'
          }`}
        >
          {/* Row A: Marker Type + Label + Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div className="inline-flex p-0.5 bg-black/[0.045] dark:bg-white/[0.07] rounded-lg shrink-0">
                {(Object.keys(CATEGORY_META) as BlueprintCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => updateSingleAnnotation(selectedAnnotation.id, { category: cat })}
                    className={`px-2 py-0.5 text-[10.5px] rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      selectedAnnotation.category === cat
                        ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                        : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                    }`}
                  >
                    {CATEGORY_META[cat].symbol} {CATEGORY_META[cat].short}
                  </button>
                ))}
              </div>

              <input
                type="text"
                value={labelDraft}
                onChange={(e) => setLabelDraft(e.target.value)}
                onBlur={() => {
                  const trimmed = labelDraft.trim();
                  if (trimmed && trimmed !== selectedAnnotation.label) {
                    updateSingleAnnotation(selectedAnnotation.id, { label: trimmed });
                  } else {
                    setLabelDraft(selectedAnnotation.label);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    (e.currentTarget as HTMLInputElement).blur();
                  }
                }}
                placeholder="标注名称"
                className="min-w-[120px] flex-1 px-2 py-1 text-xs font-medium bg-white dark:bg-[#222226] border border-black/[0.08] dark:border-white/[0.1] rounded-lg focus:outline-none focus:border-neutral-500"
              />
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  updateAnnotations((prev) =>
                    prev.filter((a) => a.id !== selectedAnnotation.id)
                  );
                  setSelectedAnnotationId(null);
                  onNotify('已删除该总图标注');
                }}
                title="删除标注"
                className="p-1.5 text-neutral-400 hover:text-[#C44536] hover:bg-black/[0.045] dark:hover:bg-white/[0.08] rounded-lg cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedAnnotationId(null)}
                title="收起详情栏"
                className="p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.045] dark:hover:bg-white/[0.08] rounded-lg cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Row B: Bound Task + Micro File Chain (Leader Callout) */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            {/* Task binding side */}
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1 text-[11px] text-neutral-400 shrink-0">
                <Link2 className="w-3 h-3" />
                关联任务
              </span>

              {selectedTask ? (
                <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white dark:bg-[#232327] border border-black/[0.08] dark:border-white/[0.1]">
                  <button
                    type="button"
                    onClick={() => onToggleTaskDone(project.id, selectedTask.id)}
                    className={`w-3.5 h-3.5 rounded flex items-center justify-center border cursor-pointer ${
                      selectedTask.status === 'done'
                        ? 'bg-neutral-900 border-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                        : 'border-neutral-400'
                    }`}
                  >
                    {selectedTask.status === 'done' && <Check className="w-2.5 h-2.5" />}
                  </button>
                  <span
                    className={`max-w-[180px] truncate font-medium ${
                      selectedTask.status === 'done' ? 'line-through text-neutral-400' : ''
                    }`}
                  >
                    {selectedTask.title}
                  </span>
                  {selectedTask.scheduledDate && (
                    <button
                      type="button"
                      onClick={() => onJumpToTaskSchedule(project.id, selectedTask)}
                      title="跳转到日程视图查看此排期"
                      className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-black/[0.045] dark:bg-white/[0.08] text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.09] cursor-pointer"
                    >
                      {formatShortDate(selectedTask.scheduledDate)}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onEditTask(project.id, selectedTask)}
                    title="编辑任务详情"
                    className="p-0.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-white cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateSingleAnnotation(selectedAnnotation.id, { taskId: undefined })
                    }
                    title="解除任务绑定"
                    className="p-0.5 text-neutral-400 hover:text-[#C44536] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value=""
                    onChange={(e) => {
                      const tid = e.target.value;
                      if (!tid) return;
                      const t = tasksById.get(tid);
                      updateSingleAnnotation(selectedAnnotation.id, {
                        taskId: tid,
                        label: t?.title || selectedAnnotation.label,
                      });
                    }}
                    className="px-2 py-1 text-[11px] bg-white dark:bg-[#222226] border border-black/[0.08] dark:border-white/[0.1] rounded-lg focus:outline-none cursor-pointer"
                  >
                    <option value="">绑定已有任务…</option>
                    {project.tasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.status === 'done' ? '✓ ' : ''}
                        {t.title}
                      </option>
                    ))}
                  </select>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const title = (newTaskTitleDraft || selectedAnnotation.label).trim();
                      if (!title) return;
                      const created = onCreateBoundTask(project.id, title, todayIso);
                      updateSingleAnnotation(selectedAnnotation.id, {
                        taskId: created.id,
                        label: created.title,
                      });
                      setNewTaskTitleDraft('');
                      onNotify(`已新建任务「${created.title}」并绑定到此位置`);
                    }}
                    className="inline-flex items-center gap-1"
                  >
                    <input
                      type="text"
                      value={newTaskTitleDraft}
                      onChange={(e) => setNewTaskTitleDraft(e.target.value)}
                      placeholder="或输入新任务名…"
                      className="w-32 px-2 py-1 text-[11px] bg-white dark:bg-[#222226] border border-black/[0.08] dark:border-white/[0.1] rounded-lg focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-2 py-1 text-[11px] font-medium bg-black/[0.06] dark:bg-white/[0.1] hover:bg-black/[0.1] dark:hover:bg-white/[0.16] rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      新建并绑定
                    </button>
                  </form>
                </div>
              )}
            </div>

            {/* Micro File Chain (Attach/Detach Project FileRefs) */}
            {fileRefs.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[10.5px] text-neutral-400 mr-0.5">引出文件链:</span>
                {fileRefs.map((f) => {
                  const linked = Boolean(selectedAnnotation.fileRefs?.includes(f.id));
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        const prev = selectedAnnotation.fileRefs ?? [];
                        const next = linked
                          ? prev.filter((id) => id !== f.id)
                          : [...prev, f.id];
                        updateSingleAnnotation(selectedAnnotation.id, { fileRefs: next });
                      }}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10.5px] font-mono rounded-md border transition-colors cursor-pointer ${
                        linked
                          ? f.changed
                            ? 'bg-[#C44536] border-[#C44536] text-white'
                            : 'bg-[#1C1C1E] border-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:border-[#F2F2F4] dark:text-[#161617]'
                          : 'bg-white dark:bg-[#222226] border-black/[0.08] dark:border-white/[0.1] text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
                      }`}
                    >
                      <span>{f.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
