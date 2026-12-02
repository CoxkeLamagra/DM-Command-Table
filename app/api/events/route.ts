import { getDatabase } from "@/db/sqlite";
import { withApiUser } from "@/server/http/api-handler";
import { currentSessionToken } from "@/server/identity/auth";
import { campaignEventHub } from "@/server/realtime/campaign-events";
import { campaignEventStream } from "@/server/realtime/event-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiUser(async ({ request, database, user }) =>
  campaignEventStream({
    request,
    database,
    user,
    token: await currentSessionToken(),
    hub: campaignEventHub(getDatabase),
  }),
);
