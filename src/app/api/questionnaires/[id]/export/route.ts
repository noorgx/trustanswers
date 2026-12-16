import { exportCsv } from "@/server/answers/service";
import { requireOrg } from "@/server/context";
import { problem } from "@/server/errors";

export async function GET(_req: Request, ctx: RouteContext<"/api/questionnaires/[id]/export">) {
  try {
    const org = await requireOrg({ questionnaire: ["export"] }, "export questionnaires");
    const { id } = await ctx.params;
    const { filename, body } = await exportCsv(org, id);
    return new Response(body, {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${filename}"` },
    });
  } catch (err) {
    return problem(err);
  }
}
