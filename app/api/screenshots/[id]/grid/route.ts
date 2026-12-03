import { z } from "zod";
import { apiJson, jsonBody } from "@/server/http/http";
import { withApiUser } from "@/server/http/api-handler";
import { parseInput } from "@/server/http/validation";
import { saveScreenshotGrid, screenshotGrid } from "@/server/media/screenshots";
import { normalizeGrid } from "@/domain/map-print";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const notFound = () => apiJson({ error: "Screenshot not found." }, 404);

/** `{ grid, canEdit }`: the image's print grid in its own pixels, or null. */
export const GET = withApiUser(
  async ({ database, user }, { params }: Context) => {
    const result = screenshotGrid(
      database,
      (await params).id,
      user.userId,
      user.isAdmin,
    );
    return result ? apiJson(result) : notFound();
  },
);

const gridSchema = z.object({
  grid: z
    .object({
      size: z.number().finite(),
      offsetX: z.number().finite(),
      offsetY: z.number().finite(),
    })
    .nullable(),
});

/** Sets (`{ grid }`) or clears (`{ grid: null }`) the image's print grid. */
export const PUT = withApiUser(
  async ({ request, database, user }, { params }: Context) => {
    const input = parseInput(gridSchema, await jsonBody(request));
    const grid = input.grid ? normalizeGrid(input.grid) : null;
    if (input.grid && !grid)
      return apiJson({ error: "The grid square size is not valid." }, 400);
    const id = (await params).id;
    if (!saveScreenshotGrid(database, id, user.userId, user.isAdmin, grid))
      return screenshotGrid(database, id, user.userId, user.isAdmin)
        ? apiJson({ error: "You cannot change this map's grid." }, 403)
        : notFound();
    return apiJson({ grid, canEdit: true });
  },
  { rateLimit: "mapGrid" },
);
