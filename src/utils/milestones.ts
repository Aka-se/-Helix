import { Project, ProjectMilestone } from '../types';

export function getProjectMilestones(project: Project): ProjectMilestone[] {
  if (Array.isArray(project.milestones) && project.milestones.length > 0) {
    return project.milestones;
  }
  if (project.nextMilestone.trim() || project.nextMilestoneDate) {
    return [
      {
        id: 'primary',
        title: project.nextMilestone || '待定节点',
        date: project.nextMilestoneDate,
        done: false,
      },
    ];
  }
  return [];
}

export function applyProjectMilestones(
  project: Project,
  rawMilestones: ProjectMilestone[]
): Project {
  const cleaned = rawMilestones
    .filter((m) => m.title.trim() || m.date)
    .map((m) => ({
      ...m,
      title: m.title.trim() || '阶段节点',
    }))
    .sort((a, b) => (a.date || '9999-99-99').localeCompare(b.date || '9999-99-99'));

  const nextActive = cleaned.find((m) => !m.done) ?? cleaned[cleaned.length - 1];

  return {
    ...project,
    milestones: cleaned,
    nextMilestone: nextActive?.title ?? '待定节点',
    nextMilestoneDate: nextActive?.date ?? project.nextMilestoneDate,
  };
}

export function rescheduleProjectMilestone(
  project: Project,
  milestoneId: string,
  nextDate: string
): Project {
  const current = getProjectMilestones(project);
  const updated = current.map((m) =>
    m.id === milestoneId ? { ...m, date: nextDate } : m
  );
  return applyProjectMilestones(project, updated);
}
