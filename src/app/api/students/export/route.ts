import { connection, NextResponse, type NextRequest } from "next/server";
import { studentListQuerySchema } from "@/lib/validations/students";
import type { ServiceErrorCode } from "@/services/errors";
import { exportInstituteStudentsCsv } from "@/services/students";

const exportQuerySchema = studentListQuerySchema.pick({
  search: true,
  status: true,
  batchId: true,
});

function mapServiceErrorToHttpStatus(code: ServiceErrorCode): number {
  switch (code) {
    case "UNAUTHENTICATED":
      return 401;
    case "FORBIDDEN":
    case "NO_INSTITUTE":
    case "PERMISSION_DENIED":
      return 403;
    case "VALIDATION_ERROR":
      return 400;
    case "NOT_FOUND":
      return 404;
    case "SCHEMA_NOT_READY":
      return 503;
    default:
      return 500;
  }
}

export async function GET(request: NextRequest) {
  await connection();

  try {
    const searchParams = request.nextUrl.searchParams;
    const rawSearch = searchParams.get("search");
    const rawStatus = searchParams.get("status");
    const rawBatchId = searchParams.get("batchId");

    const parsedQuery = exportQuerySchema.safeParse({
      search: rawSearch ?? undefined,
      status: rawStatus && rawStatus !== "" ? rawStatus : undefined,
      batchId: rawBatchId && rawBatchId !== "" ? rawBatchId : undefined,
    });

    if (!parsedQuery.success) {
      return NextResponse.json(
        {
          ok: false,
          code: "VALIDATION_ERROR",
          message:
            parsedQuery.error.issues[0]?.message ??
            "Invalid student export filter parameters.",
        },
        {
          status: 400,
          headers: {
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          },
        }
      );
    }

    const result = await exportInstituteStudentsCsv(parsedQuery.data);

    if (!result.ok) {
      const httpStatus = mapServiceErrorToHttpStatus(result.code);
      return NextResponse.json(
        {
          ok: false,
          code: result.code,
          message:
            httpStatus === 500
              ? "Unable to export students right now."
              : result.message,
        },
        {
          status: httpStatus,
          headers: {
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          },
        }
      );
    }

    return new NextResponse(result.data.csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${result.data.filename}"`,
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: "DATABASE_ERROR",
        message: "Unable to export students right now.",
      },
      {
        status: 500,
        headers: {
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      }
    );
  }
}
