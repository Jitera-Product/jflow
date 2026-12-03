import { slugOfProjectUrl } from '../src/linear/slugOfProjectUrl.js';
import type { TrackerProject } from '../src/linear/types.js';

// Like Linear: a P-ID ref returns the project with its projectId, a slug or URL ref without it.
export function fakeTracker(project: TrackerProject) {
  const t = {
    labels: project.flowLabel ? [project.flowLabel] : ([] as string[]),
    async getProject(ref: string): Promise<TrackerProject | null> {
      const r = ref.trim();
      const byId = r.toUpperCase() === project.projectId;
      if (!byId && r !== project.slugId && slugOfProjectUrl(r) !== project.slugId) return null;
      return { ...project, projectId: byId ? project.projectId : null, flowLabel: t.labels[0] ?? null };
    },
    async setFlowLabel(_id: string, label: string) { t.labels = [label]; },
  };
  return t;
}
