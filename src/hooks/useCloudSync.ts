import { useCallback, useEffect, useRef, useState } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import { OperationType, auth, db, googleProvider, handleFirestoreError } from '../firebase';
import { AppSettings, Project } from '../types';
import {
  cloudDocToProject,
  mergeProjectArchives,
  replaceOrUpsertCloudProjects,
  syncPreferencesToCloud,
  syncProjectDiffToCloud,
} from '../utils/cloudSync';

const SYNCED_UIDS_KEY = 'helix_cloud_synced_uids_v1';
const LOCAL_EDITED_KEY = 'helix_local_edited_v1';

export type CloudSyncState =
  | 'local'
  | 'connecting'
  | 'synced'
  | 'syncing'
  | 'needs_action'
  | 'error';

export interface CloudMigrationPrompt {
  mode: 'upload_local' | 'merge_or_cloud';
  localCount: number;
  cloudCount: number;
}

function getSyncedUids(): Set<string> {
  try {
    const raw = localStorage.getItem(SYNCED_UIDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed.filter((x) => typeof x === 'string'));
    }
  } catch {
    // Ignore
  }
  return new Set();
}

function markUidSynced(uid: string): void {
  try {
    const set = getSyncedUids();
    set.add(uid);
    localStorage.setItem(SYNCED_UIDS_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // Ignore
  }
}

export function markLocalArchiveEdited(): void {
  try {
    localStorage.setItem(LOCAL_EDITED_KEY, '1');
  } catch {
    // Ignore
  }
}

export function hasLocalArchiveEdits(): boolean {
  try {
    return localStorage.getItem(LOCAL_EDITED_KEY) === '1';
  } catch {
    return false;
  }
}

interface UseCloudSyncOptions {
  projects: Project[];
  settings: AppSettings;
  onApplyRemoteProjects: (next: Project[]) => void;
  onApplyRemoteSettings: (next: Partial<AppSettings>) => void;
  onNotify: (message: string) => void;
}

export function useCloudSync({
  projects,
  settings,
  onApplyRemoteProjects,
  onApplyRemoteSettings,
  onNotify,
}: UseCloudSyncOptions) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [syncState, setSyncState] = useState<CloudSyncState>('local');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [migrationPrompt, setMigrationPrompt] = useState<CloudMigrationPrompt | null>(null);

  const projectsRef = useRef<Project[]>(projects);
  projectsRef.current = projects;

  const settingsRef = useRef<AppSettings>(settings);
  settingsRef.current = settings;

  const knownCloudIdsRef = useRef<Set<string>>(new Set());
  const cloudProjectsCacheRef = useRef<Project[]>([]);
  const prefsExistInCloudRef = useRef<boolean>(false);
  const initialSnapshotHandledRef = useRef<boolean>(false);
  const applyingRemoteRef = useRef<boolean>(false);
  const settingsDebounceRef = useRef<number | null>(null);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        knownCloudIdsRef.current = new Set();
        cloudProjectsCacheRef.current = [];
        prefsExistInCloudRef.current = false;
        initialSnapshotHandledRef.current = false;
        setMigrationPrompt(null);
        setSyncError(null);
        setSyncState('local');
      } else {
        setSyncState('connecting');
      }
    });
    return unsubscribe;
  }, []);

  // Subscribe to Firestore projects & preferences once authenticated
  const uid = user?.uid ?? null;

  useEffect(() => {
    if (!authReady || !uid) return;

    initialSnapshotHandledRef.current = false;
    setSyncState('connecting');
    setSyncError(null);

    const projectsPath = `users/${uid}/projects`;
    const projectsQuery = query(
      collection(db, 'users', uid, 'projects'),
      where('ownerId', '==', uid),
      limit(200)
    );

    const unsubProjects = onSnapshot(
      projectsQuery,
      (snapshot) => {
        const docsWithOrder = snapshot.docs.map((docSnap, idx) => {
          const data = docSnap.data() as Record<string, unknown>;
          const sortOrder =
            typeof data.sortOrder === 'number' && Number.isFinite(data.sortOrder)
              ? data.sortOrder
              : idx;
          return {
            sortOrder,
            project: cloudDocToProject(data, docSnap.id),
          };
        });

        docsWithOrder.sort((a, b) => a.sortOrder - b.sortOrder);
        const cloudProjects = docsWithOrder.map((entry) => entry.project);
        cloudProjectsCacheRef.current = cloudProjects;
        knownCloudIdsRef.current = new Set(snapshot.docs.map((d) => d.id));

        if (!initialSnapshotHandledRef.current) {
          initialSnapshotHandledRef.current = true;
          const alreadySyncedOnThisBrowser = getSyncedUids().has(uid);
          const localHasCustomEdits = hasLocalArchiveEdits();
          const localCount = projectsRef.current.length;

          if (cloudProjects.length === 0) {
            // Cloud archive is empty: never auto-write inside onSnapshot; let user confirm 1-click upload
            setMigrationPrompt({
              mode: 'upload_local',
              localCount,
              cloudCount: 0,
            });
            setSyncState('needs_action');
            return;
          }

          if (!alreadySyncedOnThisBrowser && localHasCustomEdits && localCount > 0) {
            // Both local custom edits and cloud archive exist on first login on this browser
            setMigrationPrompt({
              mode: 'merge_or_cloud',
              localCount,
              cloudCount: cloudProjects.length,
            });
            setSyncState('needs_action');
            return;
          }

          // Smooth automatic cloud load
          markUidSynced(uid);
          setMigrationPrompt(null);
          applyingRemoteRef.current = true;
          onApplyRemoteProjects(cloudProjects);
          window.setTimeout(() => {
            applyingRemoteRef.current = false;
          }, 0);
          setLastSyncedAt(new Date());
          setSyncState('synced');
          return;
        }

        // Subsequent live updates (e.g. from another device or tab)
        if (!snapshot.metadata.hasPendingWrites && cloudProjects.length > 0) {
          applyingRemoteRef.current = true;
          onApplyRemoteProjects(cloudProjects);
          window.setTimeout(() => {
            applyingRemoteRef.current = false;
          }, 0);
        }
        setLastSyncedAt(new Date());
        setSyncState('synced');
      },
      (error) => {
        setSyncState('error');
        setSyncError('云端项目档案同步权限异常');
        handleFirestoreError(error, OperationType.LIST, projectsPath);
      }
    );

    const prefsPath = `users/${uid}/preferences/workspace`;
    const prefsRef = doc(db, 'users', uid, 'preferences', 'workspace');
    const unsubPrefs = onSnapshot(
      prefsRef,
      (docSnap) => {
        prefsExistInCloudRef.current = docSnap.exists();
        if (docSnap.exists() && !docSnap.metadata.hasPendingWrites) {
          const data = docSnap.data();
          applyingRemoteRef.current = true;
          onApplyRemoteSettings({
            theme: data.theme,
            uiStyle: data.uiStyle,
            defaultScheduleView: data.defaultScheduleView,
            compactIndex: Boolean(data.compactIndex),
            schedulingMode: Boolean(data.schedulingMode),
          });
          window.setTimeout(() => {
            applyingRemoteRef.current = false;
          }, 0);
        }
      },
      (error) => {
        setSyncState('error');
        setSyncError('云端偏好同步异常');
        handleFirestoreError(error, OperationType.GET, prefsPath);
      }
    );

    return () => {
      unsubProjects();
      unsubPrefs();
      if (settingsDebounceRef.current !== null) {
        window.clearTimeout(settingsDebounceRef.current);
      }
    };
  }, [authReady, uid, onApplyRemoteProjects, onApplyRemoteSettings]);

  const signInWithGoogle = useCallback(async () => {
    setAuthBusy(true);
    setSyncError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      onNotify('已登录 Google 账号，正在连接云端档案');
    } catch (error) {
      const code = (error as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      setSyncError('登录失败，请检查浏览器是否拦截了弹窗');
      onNotify('登录未完成，请允许弹窗后重试');
    } finally {
      setAuthBusy(false);
    }
  }, [onNotify]);

  const signOutUser = useCallback(async () => {
    setAuthBusy(true);
    try {
      await signOut(auth);
      onNotify('已退出云端账号，当前切换为本机离线模式');
    } catch {
      onNotify('退出登录时出现异常，请重试');
    } finally {
      setAuthBusy(false);
    }
  }, [onNotify]);

  /**
   * Push incremental project diff to Firestore whenever user commits an action.
   */
  const pushProjectDiff = useCallback(
    async (prevProjects: Project[], nextProjects: Project[]) => {
      if (!uid || applyingRemoteRef.current || migrationPrompt !== null) return;
      setSyncState('syncing');
      setSyncError(null);
      try {
        const count = await syncProjectDiffToCloud(
          uid,
          prevProjects,
          nextProjects,
          knownCloudIdsRef.current
        );
        if (count > 0) {
          setLastSyncedAt(new Date());
        }
        setSyncState('synced');
      } catch (error) {
        setSyncState('error');
        setSyncError(
          error instanceof Error && error.message.includes('Quota exceeded')
            ? '云端今日免费额度已达上限，将于明日自动重置'
            : '云端同步写入失败'
        );
        throw error;
      }
    },
    [uid, migrationPrompt]
  );

  /**
   * Push full replacement or upsert (used for smart merge import, replace import, or demo reset).
   */
  const pushFullArchive = useCallback(
    async (nextProjects: Project[], deleteMissing: boolean) => {
      if (!uid || applyingRemoteRef.current) return;
      setSyncState('syncing');
      setSyncError(null);
      try {
        await replaceOrUpsertCloudProjects(
          uid,
          nextProjects,
          knownCloudIdsRef.current,
          deleteMissing
        );
        markUidSynced(uid);
        setMigrationPrompt(null);
        setLastSyncedAt(new Date());
        setSyncState('synced');
      } catch (error) {
        setSyncState('error');
        setSyncError('云端档案上传失败');
        throw error;
      }
    },
    [uid]
  );

  /**
   * Debounced preferences sync (>= 1s to keep writes minimal and quota-friendly).
   */
  const pushSettingsChange = useCallback(
    (nextSettings: AppSettings) => {
      if (!uid || applyingRemoteRef.current) return;
      if (settingsDebounceRef.current !== null) {
        window.clearTimeout(settingsDebounceRef.current);
      }
      settingsDebounceRef.current = window.setTimeout(async () => {
        settingsDebounceRef.current = null;
        try {
          await syncPreferencesToCloud(uid, nextSettings, prefsExistInCloudRef.current);
          prefsExistInCloudRef.current = true;
          setLastSyncedAt(new Date());
        } catch {
          // Handled & logged by handleFirestoreError inside syncPreferencesToCloud
        }
      }, 1000);
    },
    [uid]
  );

  // Explicit user actions for migration choices
  const uploadLocalToCloud = useCallback(async () => {
    if (!uid) return;
    await pushFullArchive(projectsRef.current, false);
    await syncPreferencesToCloud(uid, settingsRef.current, prefsExistInCloudRef.current);
    prefsExistInCloudRef.current = true;
    onNotify(`已将本机 ${projectsRef.current.length} 份档案同步至云端`);
  }, [uid, pushFullArchive, onNotify]);

  const mergeLocalWithCloud = useCallback(async () => {
    if (!uid) return;
    const result = mergeProjectArchives(cloudProjectsCacheRef.current, projectsRef.current);
    applyingRemoteRef.current = true;
    onApplyRemoteProjects(result.merged);
    window.setTimeout(() => {
      applyingRemoteRef.current = false;
    }, 0);
    await pushFullArchive(result.merged, false);
    onNotify(
      `已合并本机与云端（共 ${result.merged.length} 份项目，新增 ${result.addedProjects} 份项目）`
    );
  }, [uid, onApplyRemoteProjects, pushFullArchive, onNotify]);

  const useCloudArchiveOnly = useCallback(() => {
    if (!uid) return;
    const cloudProjects = cloudProjectsCacheRef.current;
    markUidSynced(uid);
    setMigrationPrompt(null);
    applyingRemoteRef.current = true;
    onApplyRemoteProjects(cloudProjects);
    window.setTimeout(() => {
      applyingRemoteRef.current = false;
    }, 0);
    setLastSyncedAt(new Date());
    setSyncState('synced');
    onNotify(`已载入云端 ${cloudProjects.length} 份项目档案`);
  }, [uid, onApplyRemoteProjects, onNotify]);

  return {
    authReady,
    user,
    authBusy,
    syncState,
    syncError,
    lastSyncedAt,
    migrationPrompt,
    signInWithGoogle,
    signOutUser,
    pushProjectDiff,
    pushFullArchive,
    pushSettingsChange,
    uploadLocalToCloud,
    mergeLocalWithCloud,
    useCloudArchiveOnly,
  };
}
