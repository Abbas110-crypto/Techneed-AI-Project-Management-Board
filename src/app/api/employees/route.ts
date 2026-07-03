import { NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase";
import type { PermissionKey, Role } from "@/types/project";

type CreateEmployeePayload = {
  organizationId?: string;
  fullName?: string;
  email?: string;
  password?: string;
  role?: Role;
  department?: string;
  boardIds?: string[];
  permissions?: PermissionKey[];
};

const assignableRoles: Role[] = ["admin", "manager", "member", "viewer"];

export async function POST(request: NextRequest) {
  let payload: CreateEmployeePayload;

  try {
    payload = (await request.json()) as CreateEmployeePayload;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const fullName = payload.fullName?.trim();
  const email = payload.email?.trim().toLowerCase();
  const password = payload.password ?? "";
  const organizationId = payload.organizationId;
  const role = payload.role ?? "member";
  const department = payload.department?.trim() || "Delivery";
  const boardIds = payload.boardIds ?? [];
  const permissions = payload.permissions ?? [];

  if (!fullName || !email || password.length < 8 || !organizationId) {
    return NextResponse.json(
      { error: "Name, email, organization, and an 8 character password are required." },
      { status: 400 }
    );
  }

  if (!assignableRoles.includes(role)) {
    return NextResponse.json({ error: "Owners can only be assigned directly in Supabase." }, { status: 400 });
  }

  const authorization = request.headers.get("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : null;

  if (!token) {
    return NextResponse.json({ error: "Owner session required before Supabase credentials can be created." }, { status: 401 });
  }

  let supabase;
  try {
    supabase = createAdminSupabaseClient();
  } catch {
    return NextResponse.json({ error: "Supabase service role environment variables are not configured." }, { status: 503 });
  }

  const { data: caller, error: callerError } = await supabase.auth.getUser(token);

  if (callerError || !caller.user) {
    return NextResponse.json({ error: "Invalid owner session." }, { status: 401 });
  }

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", caller.user.id)
    .single();

  if (membershipError || !membership || !["owner", "admin"].includes(membership.role)) {
    return NextResponse.json({ error: "Only owners and admins can create employee credentials." }, { status: 403 });
  }

  const { data: createdUser, error: createUserError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: fullName,
      department,
      role
    }
  });

  if (createUserError || !createdUser.user) {
    return NextResponse.json({ error: createUserError?.message ?? "Unable to create employee." }, { status: 400 });
  }

  const userId = createdUser.user.id;

  const { error: profileError } = await supabase.from("profiles").upsert({
    id: userId,
    full_name: fullName,
    email,
    department,
    avatar: makeInitials(fullName)
  });

  if (profileError) {
    return NextResponse.json({ error: profileError.message }, { status: 400 });
  }

  const { error: memberError } = await supabase.from("organization_members").upsert({
    organization_id: organizationId,
    user_id: userId,
    role,
    status: "invited",
    permissions
  });

  if (memberError) {
    return NextResponse.json({ error: memberError.message }, { status: 400 });
  }

  if (boardIds.length > 0) {
    const { error: boardMemberError } = await supabase.from("board_members").upsert(
      boardIds.map((boardId) => ({
        board_id: boardId,
        user_id: userId,
        role: role === "viewer" ? "viewer" : "member"
      }))
    );

    if (boardMemberError) {
      return NextResponse.json({ error: boardMemberError.message }, { status: 400 });
    }
  }

  return NextResponse.json({
    employee: {
      id: userId,
      fullName,
      email,
      role,
      department,
      boardIds,
      permissions
    }
  });
}

function makeInitials(name: string) {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "TN"
  );
}
