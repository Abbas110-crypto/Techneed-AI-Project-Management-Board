export type Role = "owner" | "admin" | "manager" | "member" | "viewer";

export type BoardVisibility = "private" | "team" | "company";

export type PermissionKey =
  | "createBoards"
  | "inviteMembers"
  | "moveCards"
  | "editCards"
  | "deleteCards"
  | "manageBilling";

export type ViewMode = "board" | "table" | "calendar" | "workload";

export type Employee = {
  id: string;
  fullName: string;
  email: string;
  passwordHash?: string;
  role: Role;
  department: string;
  avatar: string;
  status: "active" | "invited" | "paused";
  boardIds: string[];
  permissions: PermissionKey[];
  lastActive: string;
};

export type Board = {
  id: string;
  name: string;
  client: string;
  description: string;
  visibility: BoardVisibility;
  accent: string;
  ownerId: string;
  memberIds: string[];
};

export type List = {
  id: string;
  boardId: string;
  title: string;
  position: number;
  limit?: number;
};

export type Label = {
  id: string;
  name: string;
  color: string;
};

export type ChecklistItem = {
  id: string;
  text: string;
  done: boolean;
};

export type Checklist = {
  id: string;
  title: string;
  items: ChecklistItem[];
};

export type Comment = {
  id: string;
  authorId: string;
  body: string;
  createdAt: string;
};

export type Attachment = {
  id: string;
  name: string;
  url: string;
  type: "brief" | "design" | "document" | "link";
};

export type Card = {
  id: string;
  boardId: string;
  listId: string;
  title: string;
  description: string;
  labelIds: string[];
  assigneeIds: string[];
  dueDate: string;
  priority: "low" | "medium" | "high" | "urgent";
  checklist: Checklist[];
  comments: Comment[];
  attachments: Attachment[];
  activity: string[];
  cover: string;
  estimate: number;
  position: number;
};
