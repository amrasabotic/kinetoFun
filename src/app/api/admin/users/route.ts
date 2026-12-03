// GET /api/admin/users — list all users (admin only).

import { NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth/admin";
import { listAllUsers } from "@/lib/data/admin-repository";
import { maskEmail } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET() {
  const admin = await getAdminUser();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const users = await listAllUsers();
    // Only a superadmin sees full email addresses.
    return NextResponse.json({
      users:
        admin.role === "superadmin"
          ? users
          : users.map((u) => ({ ...u, email: maskEmail(u.email) })),
    });
  } catch (err) {
    console.error("[api] GET /api/admin/users:", err);
    return NextResponse.json({ error: "Failed to load users." }, { status: 500 });
  }
}
