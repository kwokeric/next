import { prisma } from "@/lib/prisma";
import { getGuestProject } from "@/lib/guest";
import { FocusMode } from "@/components/FocusMode";

// Always personalized, DB-backed content — never prerender statically.
export const dynamic = "force-dynamic";

// `?task=<id>` focuses on that task (opened from a task row's target
// button); without it, Focus picks the next action itself.
export default async function FocusPage({
  searchParams,
}: {
  searchParams: Promise<{ task?: string | string[] }>;
}) {
  const { task } = await searchParams;
  const project = await getGuestProject();
  const tasks = await prisma.task.findMany({
    where: { projectId: project.id },
    orderBy: { order: "asc" },
  });

  return (
    <FocusMode
      initialTasks={tasks}
      focusTaskId={typeof task === "string" ? task : undefined}
    />
  );
}
