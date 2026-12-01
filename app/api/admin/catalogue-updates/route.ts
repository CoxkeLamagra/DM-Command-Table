import { parseInput } from "../../../../server/http/validation.ts";
import { z } from "zod";
import { requireAdministrator } from "@/server/identity/accounts";
import { apiJson, jsonBody } from "@/server/http/http";
import { withApiUser } from "@/server/http/api-handler";
import { catalogueRequest } from "@/server/administration/updates";
import { recordAuditEvent } from "@/server/support/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Checks for and installs upstream changes to the local 5etools bestiary data
// and image checkouts through the root update broker, and adds the adventure
// maps on request. The browser only picks one of three fixed actions; the
// broker decides paths, remotes and commands.
export const GET = withApiUser(
  async ({ database, user }) => {
    const result = await catalogueRequest("status");
    requireAdministrator(database, user.userId);
    return apiJson(result);
  },
  { admin: true },
);

export const POST = withApiUser(
  async ({ request, database, user }) => {
    const { action } = parseInput(
      z.object({ action: z.enum(["check", "update", "maps"]) }).strict(),
      await jsonBody(request, 1024),
    );
    requireAdministrator(database, user.userId);
    recordAuditEvent(database, {
      actorUserId: user.userId,
      resourceType: "catalogue-update",
      action: `${action}-requested`,
    });
    try {
      const result = await catalogueRequest(`catalogue-${action}`, user.userId);
      if (action === "maps" && result.supported && !result.mapsSupported)
        return apiJson(
          {
            error:
              "The installed update service cannot add the adventure maps yet. Run install-gui-updater again as root.",
          },
          503,
        );
      if (!result.supported)
        return apiJson(
          {
            error:
              "The installed update service does not support 5etools updates yet. Run install-gui-updater again as root.",
          },
          503,
        );
      return apiJson(result, 202);
    } catch {
      return apiJson(
        {
          error:
            "The local update service is unavailable or does not support 5etools updates yet. Run install-gui-updater again as root, then retry.",
        },
        503,
      );
    }
  },
  { admin: true, rateLimit: "catalogueUpdate" },
);
