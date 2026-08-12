"use client";

import Image from "next/image";
import {
  Activity,
  ArrowUpRight,
  Calendar,
  ChevronDown,
  Clock,
  Columns3,
  FileText,
  Gauge,
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  MessageSquare,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Plus,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Table,
  UserPlus,
  Users,
  X
} from "lucide-react";
import { differenceInCalendarDays, format, parseISO } from "date-fns";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  type CSSProperties,
  type DragEvent,
  type FormEvent,
  type PointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import {
  boards as seedBoards,
  cards as seedCards,
  employees as seedEmployees,
  labels as seedLabels,
  lists as seedLists
} from "@/lib/demo-data";
import { createBrowserSupabaseClient, hasSupabaseBrowserConfig } from "@/lib/supabase";
import type { Board, Card, Employee, Label, List, PermissionKey, Role, ViewMode } from "@/types/project";

type EmployeeForm = {
  fullName: string;
  email: string;
  password: string;
  role: Role;
  department: string;
  boardIds: string[];
  permissions: PermissionKey[];
};

type ActiveSection = "dashboard" | "analytics" | "access" | "team" | "settings";
type ListsPerView = 4 | 5 | 6;
type AgentMessage = {
  id: string;
  role: "assistant" | "user";
  body: string;
  tone?: "success" | "warning";
};

type AgentAction = {
  action: "create" | "update" | "move" | "comment" | "delete" | "none";
  reply: string;
  targetCardId: string | null;
  targetListId: string | null;
  title: string | null;
  description: string | null;
  comment: string | null;
  appendDescription: boolean;
  priority: Card["priority"] | null;
  dueDate: string | null;
  labelIds: string[] | null;
};

type DashboardCardRow = {
  id: string;
  board_id: string;
  list_id: string;
  title: string;
  description: string;
  label_ids: string[] | null;
  assignee_ids: string[] | null;
  due_date: string | null;
  priority: Card["priority"];
  checklist: Card["checklist"] | null;
  attachments: Card["attachments"] | null;
  activity: string[] | null;
  cover: string | null;
  estimate: number | null;
  position: number | null;
};

type DashboardCommentRow = {
  id: string;
  card_id: string;
  author_id: string;
  body: string;
  created_at: string;
};

type DashboardBoardRow = {
  id: string;
  name: string;
  client: string;
  description: string;
  visibility: Board["visibility"];
  accent: string;
  owner_id: string;
  member_ids: string[] | null;
  position: number | null;
};

type DashboardListRow = {
  id: string;
  board_id: string;
  title: string;
  position: number;
  card_limit: number | null;
};

type DashboardMemberRow = {
  id: string;
  full_name: string;
  email: string;
  role: Role;
  department: string;
  avatar: string;
  status: Employee["status"];
  board_ids: string[] | null;
  permissions: PermissionKey[] | null;
  last_active: string;
};

type DashboardLabelRow = {
  id: string;
  name: string;
  color: string;
};

const roleOptions: Role[] = ["admin", "manager", "member", "viewer"];

const permissionOptions: Array<{ key: PermissionKey; label: string }> = [
  { key: "createBoards", label: "Create boards" },
  { key: "inviteMembers", label: "Invite staff" },
  { key: "moveCards", label: "Move cards" },
  { key: "editCards", label: "Edit cards" },
  { key: "deleteCards", label: "Delete cards" },
  { key: "manageBilling", label: "Billing" }
];

const defaultEmployeeForm: EmployeeForm = {
  fullName: "",
  email: "",
  password: "",
  role: "member",
  department: "Delivery",
  boardIds: ["b-design"],
  permissions: ["moveCards", "editCards"]
};

function cardToSupabaseRow(card: Card): Omit<DashboardCardRow, "comments"> {
  return {
    id: card.id,
    board_id: card.boardId,
    list_id: card.listId,
    title: card.title,
    description: card.description,
    label_ids: card.labelIds,
    assignee_ids: card.assigneeIds,
    due_date: card.dueDate,
    priority: card.priority,
    checklist: card.checklist,
    attachments: card.attachments,
    activity: card.activity,
    cover: card.cover,
    estimate: card.estimate,
    position: card.position
  };
}

function commentToSupabaseRow(cardId: string, comment: Card["comments"][number]): DashboardCommentRow {
  return {
    id: comment.id,
    card_id: cardId,
    author_id: comment.authorId,
    body: comment.body,
    created_at: comment.createdAt
  };
}

function hydrateCardsFromSupabase(cardRows: DashboardCardRow[], commentRows: DashboardCommentRow[]) {
  const commentsByCard = commentRows.reduce<Map<string, Card["comments"]>>((map, row) => {
    const current = map.get(row.card_id) ?? [];
    current.push({
      id: row.id,
      authorId: row.author_id,
      body: row.body,
      createdAt: row.created_at
    });
    map.set(row.card_id, current);
    return map;
  }, new Map());

  return cardRows.map<Card>((row) => ({
    id: row.id,
    boardId: row.board_id,
    listId: row.list_id,
    title: row.title,
    description: row.description,
    labelIds: row.label_ids ?? [],
    assigneeIds: row.assignee_ids ?? [],
    dueDate: row.due_date ?? new Date().toISOString().slice(0, 10),
    priority: row.priority,
    checklist: row.checklist ?? [],
    comments: commentsByCard.get(row.id) ?? [],
    attachments: row.attachments ?? [],
    activity: row.activity ?? [],
    cover: row.cover ?? defaultCoverForCard(row.board_id, row.label_ids ?? [], row.title),
    estimate: Number(row.estimate ?? 0),
    position: row.position ?? 0
  }));
}

function hydrateBoardsFromSupabase(rows: DashboardBoardRow[]): Board[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    client: row.client,
    description: row.description,
    visibility: row.visibility,
    accent: row.accent,
    ownerId: row.owner_id,
    memberIds: row.member_ids ?? []
  }));
}

function hydrateListsFromSupabase(rows: DashboardListRow[]): List[] {
  return rows.map((row) => ({
    id: row.id,
    boardId: row.board_id,
    title: row.title,
    position: row.position,
    limit: row.card_limit ?? undefined
  }));
}

function hydrateMembersFromSupabase(rows: DashboardMemberRow[]): Employee[] {
  return rows.map((row) => ({
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    passwordHash: seedEmployees.find((member) => member.email === row.email)?.passwordHash,
    role: row.role,
    department: row.department,
    avatar: row.avatar,
    status: row.status,
    boardIds: row.board_ids ?? [],
    permissions: row.permissions ?? [],
    lastActive: row.last_active
  }));
}

function hydrateLabelsFromSupabase(rows: DashboardLabelRow[]): Label[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    color: row.color
  }));
}

function employeeToSupabaseRow(employee: Employee) {
  return {
    id: employee.id,
    full_name: employee.fullName,
    email: employee.email.toLowerCase(),
    role: employee.role,
    department: employee.department,
    avatar: employee.avatar,
    status: employee.status,
    board_ids: employee.boardIds,
    permissions: employee.permissions,
    last_active: employee.lastActive
  };
}

async function saveCredentialToSupabase(supabase: SupabaseClient, employee: Employee) {
  if (!employee.passwordHash) {
    return;
  }

  const { error } = await supabase.from("dashboard_member_credentials").upsert(
    {
      member_id: employee.id,
      password_hash: employee.passwordHash
    },
    { onConflict: "member_id" }
  );

  if (error) {
    throw error;
  }
}

async function verifyDashboardCredential(supabase: SupabaseClient, email: string, passwordHash: string) {
  const { data, error } = await supabase.rpc("verify_dashboard_login", {
    login_email: email,
    login_password_hash: passwordHash
  });

  if (error || !Array.isArray(data)) {
    return null;
  }

  return (data as Array<{ id: string }>)[0]?.id ?? null;
}

function boardToSupabaseRow(board: Board, index: number) {
  return {
    id: board.id,
    name: board.name,
    client: board.client,
    description: board.description,
    visibility: board.visibility,
    accent: board.accent,
    owner_id: board.ownerId,
    member_ids: board.memberIds,
    position: index + 1
  };
}

async function saveWorkspaceToSupabase(supabase: SupabaseClient, boards: Board[], members: Employee[]) {
  const memberRows = members.map(employeeToSupabaseRow);
  const boardRows = boards.map(boardToSupabaseRow);

  if (memberRows.length > 0) {
    const { error: membersError } = await supabase.from("dashboard_members").upsert(memberRows, { onConflict: "id" });
    if (membersError) {
      throw membersError;
    }
  }

  if (boardRows.length > 0) {
    const { error: boardsError } = await supabase.from("dashboard_boards").upsert(boardRows, { onConflict: "id" });
    if (boardsError) {
      throw boardsError;
    }
  }
}

async function hashPassword(password: string) {
  const encoded = new TextEncoder().encode(password);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function loadWorkspaceFromSupabase(supabase: SupabaseClient) {
  const [boardsResult, listsResult, membersResult, labelsResult] = await Promise.all([
    supabase.from("dashboard_boards").select("*").order("position", { ascending: true }),
    supabase.from("dashboard_lists").select("*").order("position", { ascending: true }),
    supabase.from("dashboard_members").select("*").order("full_name", { ascending: true }),
    supabase.from("dashboard_labels").select("*").order("name", { ascending: true })
  ]);

  if (boardsResult.error || listsResult.error || membersResult.error || labelsResult.error) {
    throw new Error(
      boardsResult.error?.message ??
        listsResult.error?.message ??
        membersResult.error?.message ??
        labelsResult.error?.message ??
        "Unable to load Supabase workspace data."
    );
  }

  return {
    boards: hydrateBoardsFromSupabase((boardsResult.data ?? []) as DashboardBoardRow[]),
    lists: hydrateListsFromSupabase((listsResult.data ?? []) as DashboardListRow[]),
    members: hydrateMembersFromSupabase((membersResult.data ?? []) as DashboardMemberRow[]),
    labels: hydrateLabelsFromSupabase((labelsResult.data ?? []) as DashboardLabelRow[])
  };
}

async function loadCardsFromSupabase(supabase: SupabaseClient) {
  const [{ data: cardRows, error: cardsError }, { data: commentRows, error: commentsError }] = await Promise.all([
    supabase.from("dashboard_cards").select("*").order("position", { ascending: true }),
    supabase.from("dashboard_comments").select("*").order("created_at", { ascending: true })
  ]);

  if (cardsError || commentsError) {
    throw new Error(cardsError?.message ?? commentsError?.message ?? "Unable to load Supabase cards.");
  }

  return hydrateCardsFromSupabase(
    (cardRows ?? []) as DashboardCardRow[],
    (commentRows ?? []) as DashboardCommentRow[]
  );
}

async function saveCardsToSupabase(supabase: SupabaseClient, cards: Card[]) {
  const boardIds = Array.from(new Set([...seedBoards.map((board) => board.id), ...cards.map((card) => card.boardId)]));
  const cardRows = cards.map(cardToSupabaseRow);
  const commentRows = cards.flatMap((card) => card.comments.map((comment) => commentToSupabaseRow(card.id, comment)));

  if (boardIds.length > 0) {
    const { error: deleteError } = await supabase.from("dashboard_cards").delete().in("board_id", boardIds);
    if (deleteError) {
      throw deleteError;
    }
  }

  if (cardRows.length > 0) {
    const { error: cardsError } = await supabase.from("dashboard_cards").insert(cardRows);
    if (cardsError) {
      throw cardsError;
    }
  }

  if (commentRows.length > 0) {
    const { error: commentsError } = await supabase.from("dashboard_comments").insert(commentRows);
    if (commentsError) {
      throw commentsError;
    }
  }
}

const viewTabs: Array<{ id: ViewMode; label: string; icon: typeof LayoutDashboard }> = [
  { id: "board", label: "Board", icon: Columns3 },
  { id: "table", label: "Table", icon: Table },
  { id: "calendar", label: "Calendar", icon: Calendar },
  { id: "workload", label: "Workload", icon: Gauge }
];

const listWidthByView: Record<ListsPerView, string> = {
  4: "292px",
  5: "248px",
  6: "220px"
};

const coverOptions = [
  { id: "web-development", name: "Web development", value: 'url("/covers/web-development.png")' },
  { id: "designing", name: "Designing", value: 'url("/covers/design-digital.jpg")' },
  { id: "designing-hourly", name: "Designing hourly", value: 'url("/covers/design-hourly.png")' }
] as const;

function defaultCoverForCard(boardId: string, labelIds: string[], title: string) {
  const cardProfile = `${boardId} ${labelIds.join(" ")} ${title}`.toLowerCase();

  if (cardProfile.includes("hourly")) {
    return coverOptions[2].value;
  }

  if (boardId === "b-development" || cardProfile.includes("development") || cardProfile.includes("web")) {
    return coverOptions[0].value;
  }

  return coverOptions[1].value;
}

const legacyListIdMap: Record<string, string> = {
  "l-design-backlog": "l-design-todo",
  "l-design-wireframes": "l-design-abbas",
  "l-design-visual": "l-design-tabish",
  "l-design-done": "l-design-submitted",
  "l-dev-backlog": "l-dev-todo",
  "l-dev-planning": "l-dev-murtaza",
  "l-dev-build": "l-dev-progress",
  "l-dev-qa": "l-dev-review",
  "l-dev-done": "l-dev-submitted"
};

const legacyDemoCardIds = new Set(["c-1", "c-2", "c-3", "c-4", "c-5", "c-6", "c-7", "c-8", "c-dev-1", "c-dev-2", "c-dev-3", "c-dev-4"]);

function normalizeCardsForLists(cards: Card[]) {
  const validListIds = new Set(seedLists.map((list) => list.id));
  const firstListByBoard = seedLists.reduce<Record<string, string>>((map, list) => {
    if (!map[list.boardId] || list.position < (seedLists.find((item) => item.id === map[list.boardId])?.position ?? 0)) {
      map[list.boardId] = list.id;
    }

    return map;
  }, {});

  return cards.map<Card>((card) => {
    const nextListId = validListIds.has(card.listId)
      ? card.listId
      : legacyListIdMap[card.listId] ?? firstListByBoard[card.boardId] ?? card.listId;
    const nextList = seedLists.find((list) => list.id === nextListId);

    return {
      ...card,
      boardId: nextList?.boardId ?? card.boardId,
      listId: nextListId
    };
  });
}

function isLegacyDemoCardSet(cards: Card[]) {
  return cards.some((card) => legacyDemoCardIds.has(card.id));
}

function upgradeDemoCards(cards: Card[]) {
  if (!isLegacyDemoCardSet(cards)) {
    return normalizeCardsForLists(cards);
  }

  const seedCardIds = new Set(seedCards.map((card) => card.id));
  const customCards = cards.filter((card) => !legacyDemoCardIds.has(card.id) && !seedCardIds.has(card.id));

  return normalizeCardsForLists([...customCards, ...seedCards]);
}

const agentStopWords = new Set([
  "card",
  "task",
  "ticket",
  "create",
  "update",
  "change",
  "delete",
  "remove",
  "move",
  "content",
  "description",
  "title",
  "with",
  "into",
  "from",
  "that",
  "this",
  "please"
]);

const initialAgentMessages: AgentMessage[] = [
  {
    id: "agent-welcome",
    role: "assistant",
    body: "I am your Techneed AI Copilot. Tell me the board outcome you want, and I can create cards, move tasks, update details, or add comments."
  }
];

export function Dashboard() {
  const [boards, setBoards] = useState(seedBoards);
  const [lists, setLists] = useState(seedLists);
  const [labels, setLabels] = useState(seedLabels);
  const [cards, setCards] = useState(() => normalizeCardsForLists(seedCards));
  const [team, setTeam] = useState(seedEmployees);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(264);
  const [activeSection, setActiveSection] = useState<ActiveSection>("dashboard");
  const [activeBoardId, setActiveBoardId] = useState(seedBoards[0].id);
  const [view, setView] = useState<ViewMode>("board");
  const [listsPerView, setListsPerView] = useState<ListsPerView>(5);
  const [query, setQuery] = useState("");
  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentDraft, setEditingCommentDraft] = useState("");
  const [employeeForm, setEmployeeForm] = useState<EmployeeForm>(defaultEmployeeForm);
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [loginError, setLoginError] = useState("");
  const [provisioningMessage, setProvisioningMessage] = useState("Ready to create Supabase credentials after owner login.");
  const [agentOpen, setAgentOpen] = useState(false);
  const [agentDraft, setAgentDraft] = useState("");
  const [agentMessages, setAgentMessages] = useState<AgentMessage[]>(initialAgentMessages);
  const [agentThinking, setAgentThinking] = useState(false);
  const supabaseClient = useMemo(() => {
    if (!hasSupabaseBrowserConfig()) {
      return null;
    }

    try {
      return createBrowserSupabaseClient();
    } catch {
      return null;
    }
  }, []);
  const hasHydratedSupabase = useRef(false);
  const [, setSupabaseSyncStatus] = useState<"idle" | "syncing" | "saved" | "error">("idle");

  const ownerUser = team.find((member) => member.role === "owner") ?? team[0];
  const currentUser = team.find((member) => member.id === currentUserId) ?? ownerUser;
  const canManageWorkspace = ["owner", "admin", "manager"].includes(currentUser.role);
  const canViewAnalytics = currentUser.role === "owner";
  const accessibleBoards = canManageWorkspace
    ? boards
    : boards.filter((board) => currentUser.boardIds.includes(board.id));
  const activeBoard = accessibleBoards.find((board) => board.id === activeBoardId) ?? accessibleBoards[0] ?? boards[0];
  const boardLists = useMemo(
    () => lists.filter((list) => list.boardId === activeBoard.id).sort((a, b) => a.position - b.position),
    [activeBoard.id, lists]
  );
  const boardMembers = team.filter((member) => activeBoard.memberIds.includes(member.id));
  const selectedCard = cards.find((card) => card.id === selectedCardId) ?? null;
  const boardCards = useMemo(
    () => cards.filter((card) => card.boardId === activeBoard.id).sort((a, b) => a.position - b.position),
    [activeBoard.id, cards]
  );
  const visibleCards = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return boardCards
      .filter((card) => {
        if (!normalizedQuery) {
          return true;
        }

        return [card.title, card.description, card.priority].some((value) =>
          value.toLowerCase().includes(normalizedQuery)
        );
      });
  }, [boardCards, query]);

  const completionRate = useMemo(() => {
    const doneList = boardLists.find(
      (list) =>
        list.title.toLowerCase() === "done" ||
        list.title.toLowerCase() === "closed" ||
        list.title.toLowerCase() === "submitted"
    );

    if (!doneList || boardCards.length === 0) {
      return 0;
    }

    return Math.round((boardCards.filter((card) => card.listId === doneList.id).length / boardCards.length) * 100);
  }, [boardCards, boardLists]);

  const urgentCards = boardCards.filter((card) => card.priority === "urgent").length;
  const totalEstimate = boardCards.reduce((total, card) => total + card.estimate, 0);
  const nextDueCard = [...boardCards].sort(
    (a, b) => parseISO(a.dueDate).getTime() - parseISO(b.dueDate).getTime()
  )[0];
  const trendBars = useMemo(() => {
    const maxCards = Math.max(1, ...boardLists.map((list) => boardCards.filter((card) => card.listId === list.id).length));

    return boardLists.slice(0, 7).map((list) => {
      const listCardCount = boardCards.filter((card) => card.listId === list.id).length;
      return {
        id: list.id,
        title: list.title,
        count: listCardCount,
        height: `${Math.max(16, Math.round((listCardCount / maxCards) * 92))}%`
      };
    });
  }, [boardCards, boardLists]);
  const upcomingCards = useMemo(
    () => [...boardCards].sort((a, b) => parseISO(a.dueDate).getTime() - parseISO(b.dueDate).getTime()).slice(0, 5),
    [boardCards]
  );

  useEffect(() => {
    if (!supabaseClient) {
      return;
    }

    const client = supabaseClient;
    let cancelled = false;

    async function hydrateDashboard() {
      setSupabaseSyncStatus("syncing");

      try {
        try {
          const workspace = await loadWorkspaceFromSupabase(client);

          if (cancelled) {
            return;
          }

          if (workspace.boards.length > 0) {
            setBoards(workspace.boards);
          }

          if (workspace.lists.length > 0) {
            setLists(workspace.lists);
          }

          if (workspace.members.length > 0) {
            setTeam(workspace.members);
          }

          if (workspace.labels.length > 0) {
            setLabels(workspace.labels);
          }
        } catch (error) {
          console.warn("Supabase workspace metadata was not loaded; using local fallback data.", error);
        }

        const supabaseCards = await loadCardsFromSupabase(client);

        if (cancelled) {
          return;
        }

        if (supabaseCards.length > 0) {
          const nextCards = upgradeDemoCards(supabaseCards);
          setCards(nextCards);

          if (isLegacyDemoCardSet(supabaseCards)) {
            await saveCardsToSupabase(client, nextCards);
          }
        } else {
          await saveCardsToSupabase(client, normalizeCardsForLists(seedCards));
        }

        hasHydratedSupabase.current = true;
        setSupabaseSyncStatus("saved");
      } catch (error) {
        console.error("Supabase dashboard sync failed", error);
        hasHydratedSupabase.current = true;
        setSupabaseSyncStatus("error");
      }
    }

    void hydrateDashboard();

    return () => {
      cancelled = true;
    };
  }, [supabaseClient]);

  useEffect(() => {
    if (!supabaseClient || !hasHydratedSupabase.current) {
      return;
    }

    setSupabaseSyncStatus("syncing");
    const timeoutId = window.setTimeout(() => {
      saveCardsToSupabase(supabaseClient, cards)
        .then(() => setSupabaseSyncStatus("saved"))
        .catch((error) => {
          console.error("Supabase dashboard save failed", error);
          setSupabaseSyncStatus("error");
        });
    }, 650);

    return () => window.clearTimeout(timeoutId);
  }, [cards, supabaseClient]);

  useEffect(() => {
    if (!supabaseClient || !hasHydratedSupabase.current) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      saveWorkspaceToSupabase(supabaseClient, boards, team).catch((error) => {
        console.error("Supabase workspace save failed", error);
      });
    }, 650);

    return () => window.clearTimeout(timeoutId);
  }, [boards, supabaseClient, team]);

  function cardsForList(listId: string) {
    return visibleCards.filter((card) => card.listId === listId);
  }

  function cardAssignees(card: Card) {
    return team.filter((member) => card.assigneeIds.includes(member.id));
  }

  function toggleCardMember(card: Card, employeeId: string) {
    const isAssigned = card.assigneeIds.includes(employeeId);
    const employee = team.find((member) => member.id === employeeId);

    updateCard(card.id, {
      assigneeIds: isAssigned
        ? card.assigneeIds.filter((memberId) => memberId !== employeeId)
        : [...card.assigneeIds, employeeId],
      activity: [
        `${employee?.fullName ?? "Team member"} ${isAssigned ? "removed from" : "assigned to"} this card`,
        ...card.activity
      ]
    });
  }

  function dueTone(dueDate: string) {
    const days = differenceInCalendarDays(parseISO(dueDate), new Date());

    if (days < 0) {
      return "danger";
    }

    if (days <= 2) {
      return "warning";
    }

    return "calm";
  }

  function handleDragStart(event: DragEvent<HTMLElement>, cardId: string) {
    setDraggedCardId(cardId);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", cardId);
  }

  function handleDrop(listId: string) {
    if (!draggedCardId) {
      return;
    }

    const destination = lists.find((list) => list.id === listId);
    if (!destination) {
      setDraggedCardId(null);
      return;
    }

    setCards((current) => {
      const draggedCard = current.find((card) => card.id === draggedCardId);

      if (!draggedCard) {
        return current;
      }

      const targetCards = current
        .filter((card) => card.id !== draggedCardId && card.boardId === destination.boardId && card.listId === listId)
        .sort((a, b) => a.position - b.position);
      const targetPositions = new Map<string, number>([
        [draggedCardId, 1],
        ...targetCards.map<[string, number]>((card, index) => [card.id, index + 2])
      ]);
      const sourcePositions =
        draggedCard.listId === listId
          ? new Map<string, number>()
          : new Map(
              current
                .filter(
                  (card) =>
                    card.id !== draggedCardId &&
                    card.boardId === draggedCard.boardId &&
                    card.listId === draggedCard.listId
                )
                .sort((a, b) => a.position - b.position)
                .map<[string, number]>((card, index) => [card.id, index + 1])
            );

      return current.map((card) => {
        if (card.id === draggedCardId) {
          return {
            ...card,
            boardId: destination.boardId,
            listId,
            position: 1,
            activity: [`Moved to ${destination.title}`, ...card.activity]
          };
        }

        const nextPosition = targetPositions.get(card.id) ?? sourcePositions.get(card.id);
        return nextPosition ? { ...card, position: nextPosition } : card;
      });
    });
    setDraggedCardId(null);
  }

  function updateCard(cardId: string, patch: Partial<Card>) {
    setCards((current) => current.map((card) => (card.id === cardId ? { ...card, ...patch } : card)));
  }

  function moveCardToList(cardId: string, listId: string) {
    const targetList = lists.find((list) => list.id === listId);

    if (!targetList) {
      return;
    }

    setCards((current) =>
      current.map((card) => {
        if (card.id !== cardId) {
          return card;
        }

        const targetPosition =
          current.filter((item) => item.id !== cardId && item.boardId === targetList.boardId && item.listId === listId)
            .length + 1;

        return {
          ...card,
          boardId: targetList.boardId,
          listId,
          activity: [`Moved to ${targetList.title}`, ...card.activity],
          position: targetPosition
        };
      })
    );
    setActiveBoardId(targetList.boardId);
    setActiveSection("dashboard");
  }

  function createCard(listId: string, title = "Untitled card", description?: string) {
    const list = lists.find((item) => item.id === listId);
    const cardId = `c-${crypto.randomUUID()}`;
    const listCards = cards.filter((card) => card.boardId === activeBoard.id && card.listId === listId);
    const isDevelopmentBoard = activeBoard.id === "b-development";
    const labelIds = [isDevelopmentBoard ? "development" : "design"];

    const newCard: Card = {
      id: cardId,
      boardId: activeBoard.id,
      listId,
      title,
      description: description ?? `Add the project brief, requirements, and next action for ${list?.title ?? "this list"}.`,
      labelIds,
      assigneeIds: [currentUser.id],
      dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      priority: "medium",
      checklist: [],
      comments: [],
      attachments: [],
      activity: [`Created in ${list?.title ?? "board"}`],
      cover: defaultCoverForCard(activeBoard.id, labelIds, title),
      estimate: 1,
      position: listCards.length + 1
    };

    setCards((current) => [...current, newCard]);
    return newCard;
  }

  function deleteCard(cardId: string) {
    setCards((current) => current.filter((card) => card.id !== cardId));
    setSelectedCardId(null);
  }

  function handleSidebarResizeStart(event: PointerEvent<HTMLDivElement>) {
    event.preventDefault();

    const startX = event.clientX;
    const startWidth = sidebarWidth;

    function handlePointerMove(moveEvent: globalThis.PointerEvent) {
      setSidebarWidth(Math.min(360, Math.max(232, startWidth + moveEvent.clientX - startX)));
    }

    function handlePointerUp() {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
  }

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = loginForm.email.trim().toLowerCase();
    const password = loginForm.password.trim();

    if (!email || password.length < 6) {
      setLoginError("Enter your work email and a password with at least 6 characters.");
      return;
    }

    const matchedUser = team.find((member) => member.email.toLowerCase() === email);

    if (!matchedUser) {
      setLoginError("Use a Techneed owner or employee account from the workspace.");
      return;
    }

    const passwordHash = await hashPassword(password);
    let hasSupabaseAuthSession = false;
    let hasDashboardCredential = false;

    if (supabaseClient) {
      const credentialMemberId = await verifyDashboardCredential(supabaseClient, email, passwordHash);
      hasDashboardCredential = credentialMemberId === matchedUser.id;

      const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
      hasSupabaseAuthSession = !error;
    }

    const fallbackHash =
      matchedUser.passwordHash ?? seedEmployees.find((member) => member.email.toLowerCase() === email)?.passwordHash;

    if (!hasDashboardCredential && !hasSupabaseAuthSession && fallbackHash !== passwordHash) {
      setLoginError("Email or password is incorrect.");
      return;
    }

    setLoginError("");
    setCurrentUserId(matchedUser.id);
    setActiveBoardId(matchedUser.boardIds[0] ?? boards[0].id);
    setActiveSection("dashboard");
    setSidebarOpen(false);
    setSelectedCardId(null);
    setQuery("");
    setIsAuthenticated(true);
  }

  function handleLogout() {
    if (supabaseClient) {
      void supabaseClient.auth.signOut();
    }

    setIsAuthenticated(false);
    setCurrentUserId(null);
    setActiveSection("dashboard");
    setSelectedCardId(null);
    setQuery("");
    setCommentDraft("");
    setLoginForm((current) => ({ ...current, password: "" }));
  }

  function addComment(card: Card) {
    const body = commentDraft.trim();
    if (!body) {
      return;
    }

    updateCard(card.id, {
      comments: [
        ...card.comments,
        {
          id: `cm-${crypto.randomUUID()}`,
          authorId: currentUser.id,
          body,
          createdAt: new Date().toISOString()
        }
      ],
      activity: [`${currentUser.fullName} added a comment`, ...card.activity]
    });
    setCommentDraft("");
  }

  function addAgentComment(card: Card, body: string) {
    const commentBody = body.trim();
    if (!commentBody) {
      return;
    }

    updateCard(card.id, {
      comments: [
        ...card.comments,
        {
          id: `cm-${crypto.randomUUID()}`,
          authorId: currentUser.id,
          body: commentBody,
          createdAt: new Date().toISOString()
        }
      ],
      activity: [`Techneed AI Copilot added a comment`, ...card.activity]
    });
  }

  function canManageComment(comment: Card["comments"][number]) {
    return comment.authorId === currentUser.id || currentUser.role === "owner";
  }

  function beginEditComment(comment: Card["comments"][number]) {
    setEditingCommentId(comment.id);
    setEditingCommentDraft(comment.body);
  }

  function cancelCommentEdit() {
    setEditingCommentId(null);
    setEditingCommentDraft("");
  }

  function saveCommentEdit(card: Card, commentId: string) {
    const body = editingCommentDraft.trim();

    if (!body) {
      return;
    }

    updateCard(card.id, {
      comments: card.comments.map((comment) => (comment.id === commentId ? { ...comment, body } : comment)),
      activity: [`${currentUser.fullName} edited a comment`, ...card.activity]
    });
    cancelCommentEdit();
  }

  function deleteComment(card: Card, commentId: string) {
    updateCard(card.id, {
      comments: card.comments.filter((comment) => comment.id !== commentId),
      activity: [`${currentUser.fullName} deleted a comment`, ...card.activity]
    });

    if (editingCommentId === commentId) {
      cancelCommentEdit();
    }
  }

  function normalizeAgentText(value: string) {
    return value.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
  }

  function extractQuotedValue(value: string) {
    const match = value.match(/"([^"]+)"|'([^']+)'/);
    return match?.[1] ?? match?.[2] ?? "";
  }

  function inferCardTitle(command: string) {
    const quoted = extractQuotedValue(command);
    if (quoted) {
      return quoted;
    }

    const namedMatch = command.match(/\b(?:called|named|for)\s+(.+?)(?:\s+\b(?:in|to|on)\b|$)/i);
    if (namedMatch?.[1]) {
      return namedMatch[1].trim();
    }

    return "AI generated card";
  }

  function extractAgentContent(command: string) {
    const quoted = extractQuotedValue(command);
    if (quoted) {
      return quoted;
    }

    const toMatch = command.match(/\bto\s+(.+)$/i);
    return toMatch?.[1]?.trim() ?? "";
  }

  function cleanAgentCommentCandidate(value: string) {
    return value
      .replace(/\b(?:krdo|kardo|kro|karo|karna|kar do|daldo|daaldo|dalo|daalo|dal|add|write|leave)\b/gi, " ")
      .replace(/\b(?:or|aur|and)\b\s+.*$/i, "")
      .replace(/\b(?:in|to|on|me|mein|mai|m)\s+(?:review|done|backlog|planning|qa|development|design)\b.*$/i, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function extractAgentComment(command: string) {
    const quoted = extractQuotedValue(command);
    if (quoted) {
      return quoted;
    }

    const beforeMarkerMatches = Array.from(
      command.matchAll(/\b(?:mai|me|mein|m|par|pe)\s+(.+?)\s+\b(?:comment|note|remark|feedback)\b/gi)
    );
    const beforeMarker = beforeMarkerMatches.at(-1)?.[1];
    if (beforeMarker) {
      const cleaned = cleanAgentCommentCandidate(beforeMarker);
      if (cleaned) {
        return cleaned;
      }
    }

    const markerMatch = command.match(/\b(?:comment|note|remark|feedback)\b\s*(?:add|write|leave|dal|dalo|karo|karna|that|ke|:)?\s*(.+)$/i);
    const trailingMatch = command.match(/\b(?:that|ke)\s+(.+)$/i);
    const rawComment = markerMatch?.[1] ?? trailingMatch?.[1] ?? "";

    return cleanAgentCommentCandidate(
      rawComment
      .replace(/^(?:add|write|leave|dal|dalo|karo|karna|that|ke|:)\s+/i, "")
      .trim()
    );
  }

  function findListFromAgent(command: string) {
    const normalized = normalizeAgentText(command);
    return (
      boardLists.find((list) => normalized.includes(normalizeAgentText(list.title))) ??
      boardLists.find((list) => normalized.includes(list.title.split(" ")[0].toLowerCase())) ??
      boardLists[0]
    );
  }

  function findCardFromAgent(command: string) {
    const normalized = normalizeAgentText(command);

    if (selectedCard && /\b(selected|current|this)\b/.test(normalized)) {
      return selectedCard;
    }

    const exactMatch = visibleCards.find((card) => normalized.includes(normalizeAgentText(card.title)));
    if (exactMatch) {
      return exactMatch;
    }

    const commandWords = normalized
      .split(" ")
      .filter((word) => word.length > 2 && !agentStopWords.has(word));

    return visibleCards
      .map((card) => {
        const titleWords = normalizeAgentText(card.title).split(" ");
        const score = commandWords.filter((word) => titleWords.includes(word)).length;
        return { card, score };
      })
      .sort((a, b) => b.score - a.score)[0]?.score
      ? visibleCards
          .map((card) => {
            const titleWords = normalizeAgentText(card.title).split(" ");
            const score = commandWords.filter((word) => titleWords.includes(word)).length;
            return { card, score };
          })
          .sort((a, b) => b.score - a.score)[0].card
      : null;
  }

  function runFallbackAgentCommand(command: string): Omit<AgentMessage, "id" | "role"> {
    const normalized = normalizeAgentText(command);
    const isDeleteCommand = /\b(delete|remove)\b/.test(normalized);
    const isCommentCommand = /\b(comment|note|remark|feedback)\b/.test(normalized);
    const isContentCommand = /\b(content|description|details)\b/.test(normalized);
    const isTitleCommand = /\b(title|rename)\b/.test(normalized);
    const mentionsVisibleList = boardLists.some((list) => normalized.includes(normalizeAgentText(list.title)));
    const isCreateCommand =
      !isCommentCommand &&
      !isContentCommand &&
      !isTitleCommand &&
      (/\b(create|new)\b/.test(normalized) || /\badd\b.*\b(card|task|ticket)\b/.test(normalized));
    const isMoveCommand = /\b(move|status|list|send|shift|transfer)\b/.test(normalized) || mentionsVisibleList;

    if (isDeleteCommand) {
      const targetCard = findCardFromAgent(command);

      if (!targetCard) {
        return { body: "I could not find the card to delete. Mention the card title or open the card first.", tone: "warning" };
      }

      if (currentUser.role !== "owner") {
        return { body: "Delete is owner-only. Ask the owner to sign in before I remove a card.", tone: "warning" };
      }

      deleteCard(targetCard.id);
      return { body: `Deleted "${targetCard.title}" from ${activeBoard.name}.`, tone: "success" };
    }

    if (isCreateCommand) {
      const targetList = findListFromAgent(command);
      const title = inferCardTitle(command);
      const card = createCard(
        targetList.id,
        title,
        `Created by Techneed AI agent. Add the project brief, requirements, and next action.`
      );

      return { body: `Created "${card.title}" in ${targetList.title}.`, tone: "success" };
    }

    if (isCommentCommand && isMoveCommand) {
      const targetCard = findCardFromAgent(command);
      const targetList = findListFromAgent(command);
      const commentBody = extractAgentComment(command);

      if (!targetCard) {
        return { body: "I could not find which card needs the comment and move. Mention the card title or open the card first.", tone: "warning" };
      }

      if (!commentBody) {
        return { body: "I found the card, but I need the comment text before I can add it.", tone: "warning" };
      }

      updateCard(targetCard.id, {
        listId: targetList.id,
        comments: [
          ...targetCard.comments,
          {
            id: `cm-${crypto.randomUUID()}`,
            authorId: currentUser.id,
            body: commentBody,
            createdAt: new Date().toISOString()
          }
        ],
        activity: [
          `AI agent moved card to ${targetList.title}`,
          `Techneed AI Copilot added a comment`,
          ...targetCard.activity
        ]
      });
      return { body: `Added a comment to "${targetCard.title}" and moved it to ${targetList.title}.`, tone: "success" };
    }

    if (isCommentCommand) {
      const targetCard = findCardFromAgent(command);
      const commentBody = extractAgentComment(command);

      if (!targetCard) {
        return { body: "I could not find which card needs the comment. Mention the card title or open the card first.", tone: "warning" };
      }

      if (!commentBody) {
        return { body: "Tell me the comment text, preferably inside quotes, so I can add it cleanly.", tone: "warning" };
      }

      addAgentComment(targetCard, commentBody);
      return { body: `Added a comment to "${targetCard.title}".`, tone: "success" };
    }

    if (isMoveCommand) {
      const targetCard = findCardFromAgent(command);
      const targetList = findListFromAgent(command);

      if (!targetCard) {
        return { body: "I could not find the card to move. Mention the card title or select it first.", tone: "warning" };
      }

      updateCard(targetCard.id, {
        listId: targetList.id,
        activity: [`AI agent moved card to ${targetList.title}`, ...targetCard.activity]
      });
      return { body: `Moved "${targetCard.title}" to ${targetList.title}.`, tone: "success" };
    }

    if (isContentCommand || isTitleCommand || /\b(update|edit|change|add)\b/.test(normalized)) {
      const targetCard = findCardFromAgent(command);
      const newContent = extractAgentContent(command);

      if (!targetCard) {
        return { body: "I could not find which card to update. Mention the card title or open it first.", tone: "warning" };
      }

      if (!newContent) {
        return { body: "Tell me the new title or content inside quotes so I can update it cleanly.", tone: "warning" };
      }

      if (isTitleCommand) {
        updateCard(targetCard.id, {
          title: newContent,
          activity: [`AI agent renamed card to ${newContent}`, ...targetCard.activity]
        });
        return { body: `Updated the title to "${newContent}".`, tone: "success" };
      }

      const shouldAppend = /\b(add|append)\b/.test(normalized);
      updateCard(targetCard.id, {
        description: shouldAppend ? `${targetCard.description}\n\n${newContent}` : newContent,
        activity: [`AI agent updated card content`, ...targetCard.activity]
      });
      return { body: `Updated content for "${targetCard.title}".`, tone: "success" };
    }

    return {
      body: 'Try: create card "Homepage QA" in In Review, update selected card content "new copy", move logo card to Submitted, or delete selected card.',
      tone: "warning"
    };
  }

  function canHandleAgentCommandLocally(command: string) {
    const normalized = normalizeAgentText(command);
    const mentionsVisibleList = boardLists.some((list) => normalized.includes(normalizeAgentText(list.title)));

    return (
      /\b(delete|remove|comment|note|remark|feedback|content|description|details|title|rename|create|new|update|edit|change|add|move|status|list|send|shift|transfer)\b/.test(
        normalized
      ) || mentionsVisibleList
    );
  }

  function answerBoardQuestion(command: string): Omit<AgentMessage, "id" | "role"> {
    const normalized = normalizeAgentText(command);
    const listSummary = boardLists
      .map((list) => `${list.title}: ${cardsForList(list.id).length}`)
      .join(", ");
    const memberSummary = boardMembers.map((member) => `${member.fullName} (${sentenceCase(member.role)})`).join(", ");
    const urgentSummary = boardCards
      .filter((card) => card.priority === "urgent")
      .slice(0, 4)
      .map((card) => card.title)
      .join(", ");

    if (/\b(help|what can you do|kya kar|kia kar|capabilit|commands?)\b/.test(normalized)) {
      return {
        body:
          "I can create cards, move cards between lists, add comments, update title/content/priority/due date, answer board status questions, and owner can delete cards through me."
      };
    }

    if (/\b(member|team|employee|staff|kon|kaun)\b/.test(normalized)) {
      return {
        body: memberSummary
          ? `${activeBoard.name} members: ${memberSummary}.`
          : `${activeBoard.name} has no members assigned yet.`
      };
    }

    if (/\b(urgent|blocker|risk|late|overdue)\b/.test(normalized)) {
      return {
        body: urgentSummary
          ? `Urgent cards on ${activeBoard.name}: ${urgentSummary}.`
          : `${activeBoard.name} has no urgent blockers right now.`
      };
    }

    if (/\b(due|deadline|next|schedule|kab|date)\b/.test(normalized)) {
      return {
        body: nextDueCard
          ? `Next due card is "${nextDueCard.title}" on ${formatDate(nextDueCard.dueDate)}.`
          : `${activeBoard.name} has no upcoming due cards.`
      };
    }

    if (/\b(count|kitn|cards?|tasks?|lists?|tables?|status|summary|report|progress|complete)\b/.test(normalized)) {
      return {
        body: `${activeBoard.name} status: ${boardCards.length} cards across ${boardLists.length} lists, ${boardMembers.length} members, ${completionRate}% complete. Lists: ${listSummary}.`
      };
    }

    return {
      body: `${activeBoard.name} has ${boardCards.length} cards across ${boardLists.length} lists. Ask me for status, due cards, urgent work, members, or tell me what card to create/update/move.`
    };
  }

  function applyAgentAction(action: AgentAction, command: string): Omit<AgentMessage, "id" | "role"> {
    if (action.action === "delete") {
      if (currentUser.role !== "owner") {
        return { body: "Only the owner can delete cards. I can still help create, update, or move cards.", tone: "warning" };
      }

      const targetCard = cards.find((card) => card.id === action.targetCardId);
      if (!targetCard) {
        return { body: "I could not safely find the card to delete.", tone: "warning" };
      }

      deleteCard(targetCard.id);
      return { body: action.reply || `Deleted "${targetCard.title}".`, tone: "success" };
    }

    if (action.action === "create") {
      const targetList = boardLists.find((list) => list.id === action.targetListId) ?? boardLists[0];
      if (!targetList) {
        return { body: "I could not safely find a list for the new card.", tone: "warning" };
      }

      const card = createCard(
        targetList.id,
        action.title?.trim() || "AI generated card",
        action.description?.trim() || "Created by Techneed AI agent."
      );
      const labelIds = action.labelIds && action.labelIds.length > 0 ? action.labelIds : card.labelIds;

      updateCard(card.id, {
        priority: action.priority ?? card.priority,
        dueDate: action.dueDate ?? card.dueDate,
        labelIds,
        cover: defaultCoverForCard(activeBoard.id, labelIds, card.title),
        activity: ["Created by Techneed AI agent", ...card.activity]
      });

      return { body: action.reply || `Created "${card.title}" in ${targetList.title}.`, tone: "success" };
    }

    if (action.action === "move") {
      const targetCard = cards.find((card) => card.id === action.targetCardId);
      const targetList = boardLists.find((list) => list.id === action.targetListId);
      const commentBody = action.comment?.trim() || extractAgentComment(command);

      if (!targetCard || !targetList) {
        return { body: "I could not safely match the card or list to move.", tone: "warning" };
      }

      updateCard(targetCard.id, {
        listId: targetList.id,
        ...(commentBody
          ? {
              comments: [
                ...targetCard.comments,
                {
                  id: `cm-${crypto.randomUUID()}`,
                  authorId: currentUser.id,
                  body: commentBody,
                  createdAt: new Date().toISOString()
                }
              ]
            }
          : {}),
        activity: [
          `AI agent moved card to ${targetList.title}`,
          ...(commentBody ? [`Techneed AI Copilot added a comment`] : []),
          ...targetCard.activity
        ]
      });
      return {
        body:
          action.reply ||
          (commentBody
            ? `Added a comment to "${targetCard.title}" and moved it to ${targetList.title}.`
            : `Moved "${targetCard.title}" to ${targetList.title}.`),
        tone: "success"
      };
    }

    if (action.action === "comment") {
      const targetCard = cards.find((card) => card.id === action.targetCardId);
      const commentBody = action.comment?.trim() || action.description?.trim() || extractAgentComment(command);

      if (!targetCard) {
        return { body: "I could not safely find the card for that comment.", tone: "warning" };
      }

      if (!commentBody) {
        return { body: "I found the card, but I need the comment text before I can add it.", tone: "warning" };
      }

      addAgentComment(targetCard, commentBody);
      return { body: action.reply || `Added a comment to "${targetCard.title}".`, tone: "success" };
    }

    if (action.action === "update") {
      const targetCard = cards.find((card) => card.id === action.targetCardId);
      if (!targetCard) {
        return { body: "I could not safely find the card to update.", tone: "warning" };
      }

      const patch: Partial<Card> = {
        activity: ["AI agent updated card", ...targetCard.activity]
      };

      if (action.title?.trim()) {
        patch.title = action.title.trim();
      }

      if (action.description?.trim()) {
        patch.description = action.appendDescription
          ? `${targetCard.description}\n\n${action.description.trim()}`
          : action.description.trim();
      }

      if (action.priority) {
        patch.priority = action.priority;
      }

      if (action.dueDate) {
        patch.dueDate = action.dueDate;
      }

      if (action.labelIds && action.labelIds.length > 0) {
        patch.labelIds = action.labelIds;
      }

      updateCard(targetCard.id, patch);
      return { body: action.reply || `Updated "${targetCard.title}".`, tone: "success" };
    }

    return {
      body: action.reply || "I can create, update, move, and owner-delete cards. Tell me what you need changed.",
      tone: action.action === "none" ? undefined : "warning"
    };
  }

  async function requestAgentAction(command: string, timeoutMs = 6500) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

    const response = await fetch("/api/agent", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        command,
        user: {
          id: currentUser.id,
          fullName: currentUser.fullName,
          role: currentUser.role,
          permissions: currentUser.permissions
        },
        board: {
          id: activeBoard.id,
          name: activeBoard.name,
          description: activeBoard.description
        },
        lists: boardLists.map((list) => ({
          id: list.id,
          title: list.title
        })),
        labels: labels.map((label) => ({
          id: label.id,
          name: label.name
        })),
        cards: visibleCards.map((card) => ({
          id: card.id,
          title: card.title,
          description: card.description,
          listId: card.listId,
          priority: card.priority,
          dueDate: card.dueDate,
          labelIds: card.labelIds
        })),
        selectedCardId
      })
    }).finally(() => window.clearTimeout(timeoutId));

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      throw new Error(payload?.error ?? "Agent request failed.");
    }

    const payload = (await response.json()) as { action?: AgentAction };
    if (!payload.action) {
      throw new Error("Agent response was empty.");
    }

    return payload.action;
  }

  async function handleAgentSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const command = agentDraft.trim();
    if (!command) {
      return;
    }

    const userMessage: AgentMessage = { id: `agent-user-${crypto.randomUUID()}`, role: "user", body: command };
    setAgentMessages((current) => [...current, userMessage].slice(-18));
    setAgentDraft("");

    setAgentThinking(true);

    try {
      const action = await requestAgentAction(command);
      const reply = applyAgentAction(action, command);
      const assistantMessage: AgentMessage = { id: `agent-reply-${crypto.randomUUID()}`, role: "assistant", ...reply };
      setAgentMessages((current) => [...current, assistantMessage].slice(-18));
    } catch {
      const reply = runFallbackAgentCommand(command);
      const safeReply = reply.tone === "warning" && !canHandleAgentCommandLocally(command) ? answerBoardQuestion(command) : reply;
      const assistantMessage: AgentMessage = {
        id: `agent-fallback-${crypto.randomUUID()}`,
        role: "assistant",
        body: safeReply.body,
        tone: safeReply.tone
      };
      setAgentMessages((current) => [...current, assistantMessage].slice(-18));
    } finally {
      setAgentThinking(false);
    }
  }

  function toggleBoardAccess(boardId: string) {
    setEmployeeForm((current) => ({
      ...current,
      boardIds: current.boardIds.includes(boardId)
        ? current.boardIds.filter((id) => id !== boardId)
        : [...current.boardIds, boardId]
    }));
  }

  function togglePermission(permission: PermissionKey) {
    setEmployeeForm((current) => ({
      ...current,
      permissions: current.permissions.includes(permission)
        ? current.permissions.filter((item) => item !== permission)
        : [...current.permissions, permission]
    }));
  }

  async function createEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const email = employeeForm.email.trim().toLowerCase();

    if (team.some((member) => member.email.toLowerCase() === email)) {
      setProvisioningMessage("This employee email already exists in the workspace.");
      return;
    }

    if (!employeeForm.fullName.trim() || !email || employeeForm.password.length < 8) {
      setProvisioningMessage("Add a name, email, and password with at least 8 characters.");
      return;
    }

    if (employeeForm.boardIds.length === 0) {
      setProvisioningMessage("Select at least one board for this employee.");
      return;
    }

    const passwordHash = await hashPassword(employeeForm.password);
    const newEmployee: Employee = {
      id: `u-${crypto.randomUUID()}`,
      fullName: employeeForm.fullName.trim(),
      email,
      passwordHash,
      role: employeeForm.role,
      department: employeeForm.department.trim() || "Delivery",
      avatar: initials(employeeForm.fullName),
      status: "active",
      boardIds: employeeForm.boardIds,
      permissions: employeeForm.permissions,
      lastActive: new Date().toISOString()
    };
    const nextTeam = [newEmployee, ...team];
    const nextBoards = boards.map((board) =>
      employeeForm.boardIds.includes(board.id) && !board.memberIds.includes(newEmployee.id)
        ? { ...board, memberIds: [...board.memberIds, newEmployee.id] }
        : board
    );

    setTeam(nextTeam);
    setBoards(nextBoards);
    setEmployeeForm(defaultEmployeeForm);

    if (supabaseClient) {
      try {
        await saveWorkspaceToSupabase(supabaseClient, nextBoards, nextTeam);
        await saveCredentialToSupabase(supabaseClient, newEmployee);
        setProvisioningMessage(`Credentials created for ${newEmployee.fullName}.`);
        return;
      } catch (error) {
        console.error("Employee save failed", error);
      }
    }

    setProvisioningMessage(`Credentials created locally for ${newEmployee.fullName}.`);
  }

  async function deleteEmployee(employeeId: string) {
    const employee = team.find((member) => member.id === employeeId);

    if (!employee || employee.role === "owner") {
      setProvisioningMessage("Owner account cannot be deleted from the dashboard.");
      return;
    }

    const nextTeam = team.filter((member) => member.id !== employeeId);
    const nextBoards = boards.map((board) => ({
      ...board,
      memberIds: board.memberIds.filter((memberId) => memberId !== employeeId)
    }));
    const nextCards = cards.map((card) => ({
      ...card,
      assigneeIds: card.assigneeIds.filter((memberId) => memberId !== employeeId),
      activity: card.assigneeIds.includes(employeeId)
        ? [`${employee.fullName} removed from this card`, ...card.activity]
        : card.activity
    }));

    setTeam(nextTeam);
    setBoards(nextBoards);
    setCards(nextCards);

    if (selectedCard?.assigneeIds.includes(employeeId)) {
      setSelectedCardId(null);
    }

    if (supabaseClient) {
      try {
        await supabaseClient.from("dashboard_member_credentials").delete().eq("member_id", employeeId);
        const { error } = await supabaseClient.from("dashboard_members").delete().eq("id", employeeId);
        if (error) {
          throw error;
        }

        await saveWorkspaceToSupabase(supabaseClient, nextBoards, nextTeam);
        await saveCardsToSupabase(supabaseClient, nextCards);
        setProvisioningMessage(`${employee.fullName} was removed from the workspace.`);
        return;
      } catch (error) {
        console.error("Employee delete failed", error);
      }
    }

    setProvisioningMessage(`${employee.fullName} was removed locally.`);
  }

  if (!isAuthenticated) {
    return (
      <main className="login-page">
        <section className="login-card" aria-label="Techneed login">
          <div className="login-brand">
            <span className="logo-lockup">
              <Image src="/techneed-icon.png" alt="" width={34} height={34} priority />
              <strong>Techneed</strong>
            </span>
            <small>Project management workspace</small>
          </div>

          <form className="login-form" onSubmit={handleLogin}>
            <div>
              <span className="eyebrow">Workspace login</span>
              <h1>Sign in to Techneed Management Board</h1>
              <p>Owners manage access and analytics. Employees go straight to their assigned task board.</p>
            </div>

            <label>
              Work email
              <input
                onChange={(event) => setLoginForm((current) => ({ ...current, email: event.target.value }))}
                placeholder="name@techneedllc.com"
                type="email"
                value={loginForm.email}
              />
            </label>

            <label>
              Password
              <input
                onChange={(event) => setLoginForm((current) => ({ ...current, password: event.target.value }))}
                placeholder="Enter password"
                type="password"
                value={loginForm.password}
              />
            </label>

            {loginError && <p className="login-error">{loginError}</p>}

            <button className="primary-button login-submit" type="submit">
              Sign in
            </button>
          </form>

          <div className="login-preview" aria-label="Workspace summary">
            <span className="board-privacy">
              <Lock size={14} />
              Owner and employee access
            </span>
            <div>
              <h2>Two focused boards</h2>
              <div className="login-board-list">
                {boards.map((board) => (
                  <article key={board.id}>
                    <span className="board-dot" style={{ background: board.accent }} />
                    <strong>{board.name}</strong>
                    <small>{board.description}</small>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main
      className={`app-shell ${canManageWorkspace ? (sidebarOpen ? "" : "sidebar-collapsed") : "employee-shell"}`}
      style={{ "--board-accent": activeBoard.accent, "--sidebar-width": `${sidebarWidth}px` } as CSSProperties}
    >
      {canManageWorkspace && !sidebarOpen && (
        <aside className="icon-rail" aria-label="Primary navigation">
          <div className="rail-logo" aria-label="Techneed">
            <Image src="/techneed-icon.png" alt="" width={40} height={40} priority />
          </div>
          <button
            className="rail-item"
            onClick={() => setSidebarOpen(true)}
            type="button"
            title="Open admin menu"
          >
            <PanelLeftOpen size={18} />
          </button>
          <button
            className={`rail-item ${activeSection === "dashboard" ? "active" : ""}`}
            onClick={() => setActiveSection("dashboard")}
            type="button"
            title="Dashboard"
          >
            <LayoutDashboard size={18} />
          </button>
          {canViewAnalytics && (
            <button
              className={`rail-item ${activeSection === "analytics" ? "active" : ""}`}
              onClick={() => setActiveSection("analytics")}
              type="button"
              title="Owner analytics"
            >
              <Gauge size={18} />
            </button>
          )}
          <button
            className={`rail-item ${activeSection === "access" ? "active" : ""}`}
            onClick={() => setActiveSection("access")}
            type="button"
            title="Access"
          >
            <KeyRound size={18} />
          </button>
          <button
            className={`rail-item ${activeSection === "team" ? "active" : ""}`}
            onClick={() => setActiveSection("team")}
            type="button"
            title="Members"
          >
            <Users size={18} />
          </button>
          <button
            className={`rail-item rail-bottom ${activeSection === "settings" ? "active" : ""}`}
            onClick={() => setActiveSection("settings")}
            type="button"
            title="Settings"
          >
            <Settings size={18} />
          </button>
        </aside>
      )}

      {canManageWorkspace && sidebarOpen && (
        <aside className="sidebar" aria-label="Admin navigation">
          <div className="sidebar-top">
            <div className="brand-lockup">
              <Image src="/techneed-icon.png" alt="" width={40} height={40} priority />
              <strong>Techneed</strong>
            </div>
            <button className="icon-button" onClick={() => setSidebarOpen(false)} type="button" title="Close admin menu">
              <PanelLeftClose size={18} />
            </button>
          </div>

          <nav className="sidebar-nav" aria-label="Main navigation">
          <button
            className={`nav-item ${activeSection === "dashboard" ? "active" : ""}`}
            onClick={() => setActiveSection("dashboard")}
            type="button"
            title="Dashboard"
          >
            <LayoutDashboard size={18} />
            Dashboard
          </button>
          {canViewAnalytics && (
            <button
              className={`nav-item ${activeSection === "analytics" ? "active" : ""}`}
              onClick={() => setActiveSection("analytics")}
              type="button"
              title="Owner analytics"
            >
              <Gauge size={18} />
              Analytics
            </button>
          )}
          <button
            className={`nav-item ${activeSection === "access" ? "active" : ""}`}
            onClick={() => setActiveSection("access")}
            type="button"
            title="Access"
          >
            <KeyRound size={18} />
            Access
          </button>
          <button
            className={`nav-item ${activeSection === "team" ? "active" : ""}`}
            onClick={() => setActiveSection("team")}
            type="button"
            title="Members"
          >
            <Users size={18} />
            Members
          </button>
          <button
            className={`nav-item ${activeSection === "settings" ? "active" : ""}`}
            onClick={() => setActiveSection("settings")}
            type="button"
            title="Settings"
          >
            <Settings size={18} />
            Settings
          </button>
          </nav>

          <div
            aria-label="Resize admin sidebar"
            className="sidebar-resize-handle"
            onPointerDown={handleSidebarResizeStart}
            role="separator"
          />
        </aside>
      )}

      <section className="workspace">
        <header className="topbar">
          <label className={`topbar-title ${activeSection === "dashboard" && accessibleBoards.length > 1 ? "has-board-select" : ""}`}>
            <span className="topbar-mark" aria-hidden="true">
              <Image src="/techneed-icon.png" alt="" width={34} height={34} priority />
            </span>
            <span className="topbar-title-copy">
              <span className="eyebrow">Techneed LLC</span>
              <strong>{activeSection === "dashboard" ? activeBoard.name : sectionTitle(activeSection)}</strong>
            </span>
            {activeSection === "dashboard" && accessibleBoards.length > 1 && (
              <>
                <ChevronDown className="topbar-title-chevron" size={18} aria-hidden="true" />
                <select
                  aria-label="Switch board"
                  className="topbar-board-select"
                  onChange={(event) => {
                    setActiveBoardId(event.target.value);
                    setSelectedCardId(null);
                  }}
                  value={activeBoard.id}
                >
                  {accessibleBoards.map((board) => (
                    <option key={board.id} value={board.id}>
                      {board.name}
                    </option>
                  ))}
                </select>
              </>
            )}
          </label>

          <label className="search-box topbar-search">
            <Search size={18} />
            <input
              aria-label="Search cards"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search cards, priorities, notes"
              value={query}
            />
          </label>

          <div className="topbar-actions">
            <button
              className="soft-button people-button"
              disabled={!canManageWorkspace}
              onClick={() => {
                if (canManageWorkspace) {
                  setActiveSection("team");
                }
              }}
              type="button"
              title="Members"
            >
              <Users size={17} />
              <span className="topbar-avatar-stack" aria-hidden="true">
                {boardMembers.slice(0, 3).map((member) => (
                  <Avatar employee={member} key={member.id} />
                ))}
              </span>
            </button>
            <button className="soft-button logout-button" onClick={handleLogout} type="button" title="Sign out">
              <LogOut size={16} />
            </button>
          </div>
        </header>

        {activeSection === "dashboard" && renderDashboardPage()}
        {canManageWorkspace && activeSection === "analytics" && canViewAnalytics && renderAnalyticsPage()}
        {canManageWorkspace && activeSection === "access" && <section className="page-grid single">{renderAccessPanel()}</section>}
        {canManageWorkspace && activeSection === "team" && <section className="page-grid">{renderTeamPanel()}{renderTeamDirectory()}</section>}
        {canManageWorkspace && activeSection === "settings" && renderSettingsPage()}
      </section>

      {renderAgentPanel()}
      {selectedCard && renderCardDrawer(selectedCard)}
    </main>
  );

  function renderAnalyticsPage() {
    return (
      <section className="dashboard-overview owner-analytics">
        <article className="overview-card analytics-card">
          <div className="overview-heading">
            <div>
              <span className="eyebrow">Owner analysis</span>
              <h1>Project pulse</h1>
            </div>
            <span className="board-privacy">
              <Lock size={14} />
              Owner only
            </span>
          </div>

          <div className="analytics-layout">
            <div className="main-stat">
              <span>Total tasks</span>
              <strong>{boardCards.length}</strong>
              <small>{urgentCards > 0 ? `${urgentCards} urgent item` : "No urgent blockers"}</small>
            </div>

            <div className="trend-card" aria-label="Project activity trend">
              {trendBars.map((bar) => (
                <span
                  key={bar.id}
                  style={{ height: bar.height }}
                  title={`${bar.title}: ${bar.count} cards`}
                />
              ))}
            </div>
          </div>

          <div className="metric-row" aria-label="Board metrics">
            <Metric icon={Users} label="Members" tone="violet" value={boardMembers.length.toString()} />
            <Metric icon={Gauge} label="Completion" tone="green" value={`${completionRate}%`} />
            <Metric icon={Clock} label="Next due" tone="blue" value={nextDueCard ? formatDate(nextDueCard.dueDate) : "Clear"} />
            <Metric icon={Columns3} label="Workload" tone="amber" value={`${totalEstimate}h`} />
          </div>
        </article>

        <article className="overview-card schedule-card">
          <div className="overview-heading">
            <div>
              <span className="eyebrow">Schedule</span>
              <h2>Upcoming</h2>
            </div>
            <Calendar size={18} />
          </div>
          <div className="date-strip">
            {upcomingCards.map((card, index) => {
              const date = parseISO(card.dueDate);
              return (
                <span className={index === 0 ? "active" : ""} key={card.id}>
                  <small>{format(date, "EEE")}</small>
                  {format(date, "d")}
                </span>
              );
            })}
          </div>
          <div className="schedule-events">
            {upcomingCards.slice(0, 3).map((card) => (
              <button className="schedule-event" key={card.id} onClick={() => setSelectedCardId(card.id)} type="button">
                <span style={{ backgroundImage: card.cover }} />
                <strong>{card.title}</strong>
                <small>{formatDate(card.dueDate)}</small>
              </button>
            ))}
            {upcomingCards.length === 0 && <p className="empty-note">No upcoming due dates on this board.</p>}
          </div>
        </article>
      </section>
    );
  }

  function renderDashboardPage() {
    return (
      <>
        <section className="board-shell">
          <div className="board-toolbar">
            <div className="board-toolbar-title">
              <strong>Task board</strong>
              <span>
                {visibleCards.length} cards across {boardLists.length} lists
              </span>
            </div>

            <div className="board-controls">
              {view === "board" && (
                <label className="list-density-control">
                  Lists
                  <select
                    aria-label="Lists visible on screen"
                    onChange={(event) => setListsPerView(Number(event.target.value) as ListsPerView)}
                    value={listsPerView}
                  >
                    {[4, 5, 6].map((count) => (
                      <option key={count} value={count}>
                        {count}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="view-tabs" aria-label="View selector">
                {viewTabs.map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      className={`view-tab ${view === tab.id ? "active" : ""}`}
                      key={tab.id}
                      onClick={() => setView(tab.id)}
                      title={`${tab.label} view`}
                      type="button"
                    >
                      <Icon size={15} />
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {view === "board" && renderBoardView()}
          {view === "table" && renderTableView()}
          {view === "calendar" && renderCalendarView()}
          {view === "workload" && renderWorkloadView()}
        </section>
      </>
    );
  }

  function renderBoardView() {
    return (
      <div
        className="kanban-board"
        aria-label="Kanban board"
        style={{ "--list-width": listWidthByView[listsPerView] } as CSSProperties}
      >
        {boardLists.map((list) => {
          const listCards = cardsForList(list.id);
          const overLimit = list.limit ? listCards.length > list.limit : false;

          return (
            <section
              className={`kanban-list ${overLimit ? "over-limit" : ""}`}
              key={list.id}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => handleDrop(list.id)}
            >
              <header className="list-header">
                <div>
                  <h2>{list.title}</h2>
                </div>
                <button className="icon-button" type="button" title="List options">
                  <MoreHorizontal size={16} />
                </button>
              </header>

              <div className="card-stack">
                {listCards.map((card) => renderCard(card))}
              </div>
              <button className="add-card-button" onClick={() => createCard(list.id)} type="button">
                <Plus size={16} />
                Add card
              </button>
            </section>
          );
        })}
      </div>
    );
  }

  function renderCard(card: Card) {
    const assigneesForCard = cardAssignees(card);

    return (
      <article
        className={`task-card ${selectedCardId === card.id ? "selected" : ""}`}
        draggable
        key={card.id}
        onClick={() => setSelectedCardId(card.id)}
        onDragStart={(event) => handleDragStart(event, card.id)}
      >
        <div className="card-cover-image" style={{ backgroundImage: card.cover }}>
          <span className={`priority ${card.priority}`}>{card.priority}</span>
        </div>

        <div className="task-card-content">
          <h3>{card.title}</h3>
          <p>{card.description}</p>

          <div className="card-footer">
            <div className="card-meta">
              <span className={`due ${dueTone(card.dueDate)}`}>
                <Clock size={14} />
                {formatDate(card.dueDate)}
              </span>
              {card.comments.length > 0 && (
                <span>
                  <MessageSquare size={14} />
                  {card.comments.length}
                </span>
              )}
              {card.attachments.length > 0 && (
                <span>
                  <Paperclip size={14} />
                  {card.attachments.length}
                </span>
              )}
            </div>
            {assigneesForCard.length > 0 && (
              <div className="avatar-stack card-avatar-stack">
                {assigneesForCard.map((employee) => (
                  <Avatar employee={employee} key={employee.id} />
                ))}
              </div>
            )}
          </div>
        </div>
      </article>
    );
  }

  function renderTableView() {
    return (
      <div className="table-view">
        <div className="table-row table-head">
          <span>Card</span>
          <span>List</span>
          <span>Owner</span>
          <span>Due</span>
          <span>Priority</span>
        </div>
        {visibleCards.map((card) => {
          const list = lists.find((item) => item.id === card.listId);
          const assignee = cardAssignees(card)[0];

          return (
            <button className="table-row" key={card.id} onClick={() => setSelectedCardId(card.id)} type="button">
              <span>
                <strong>{card.title}</strong>
                <small>{card.description}</small>
              </span>
              <span>{list?.title ?? "List"}</span>
              <span>{assignee?.fullName ?? "Unassigned"}</span>
              <span>{formatDate(card.dueDate)}</span>
              <span className={`priority ${card.priority}`}>{card.priority}</span>
            </button>
          );
        })}
      </div>
    );
  }

  function renderCalendarView() {
    const grouped = visibleCards.reduce<Record<string, Card[]>>((accumulator, card) => {
      accumulator[card.dueDate] = [...(accumulator[card.dueDate] ?? []), card];
      return accumulator;
    }, {});

    return (
      <div className="calendar-view">
        {Object.entries(grouped).map(([date, dateCards]) => (
          <section className="calendar-day" key={date}>
            <header>
              <Calendar size={16} />
              <strong>{formatDate(date)}</strong>
            </header>
            {dateCards.map((card) => (
              <button className="calendar-card" key={card.id} onClick={() => setSelectedCardId(card.id)} type="button">
                <span style={{ backgroundImage: card.cover }} />
                {card.title}
              </button>
            ))}
          </section>
        ))}
      </div>
    );
  }

  function renderWorkloadView() {
    return (
      <div className="workload-view">
        {boardMembers.map((member) => {
          const memberCards = visibleCards.filter((card) => card.assigneeIds.includes(member.id));
          const hours = memberCards.reduce((total, card) => total + card.estimate, 0);

          return (
            <article className="workload-row" key={member.id}>
              <div className="workload-person">
                <Avatar employee={member} />
                <span>
                  <strong>{member.fullName}</strong>
                  <small>{member.department}</small>
                </span>
              </div>
              <div className="workload-bar" aria-label={`${hours} hours`}>
                <span style={{ width: `${Math.min(hours * 5, 100)}%` }} />
              </div>
              <strong>{hours}h</strong>
            </article>
          );
        })}
      </div>
    );
  }

  function renderAccessPanel() {
    return (
      <section className="access-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">Owner module</span>
            <h2>Employee access control</h2>
          </div>
          <span className="feature-icon">
            <KeyRound size={18} />
          </span>
        </div>

        <form className="employee-form" onSubmit={createEmployee}>
          <div className="form-row">
            <label>
              Full name
              <input
                onChange={(event) => setEmployeeForm((current) => ({ ...current, fullName: event.target.value }))}
                placeholder="Employee name"
                value={employeeForm.fullName}
              />
            </label>
            <label>
              Work email
              <input
                onChange={(event) => setEmployeeForm((current) => ({ ...current, email: event.target.value }))}
                placeholder="name@techneedllc.com"
                type="email"
                value={employeeForm.email}
              />
            </label>
          </div>

          <div className="form-row">
            <label>
              Temporary password
              <input
                onChange={(event) => setEmployeeForm((current) => ({ ...current, password: event.target.value }))}
                placeholder="Minimum 8 characters"
                type="password"
                value={employeeForm.password}
              />
            </label>
            <label>
              Role
              <select
                onChange={(event) =>
                  setEmployeeForm((current) => ({ ...current, role: event.target.value as Role }))
                }
                value={employeeForm.role}
              >
                {roleOptions.map((role) => (
                  <option key={role} value={role}>
                    {sentenceCase(role)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label>
            Department
            <input
              onChange={(event) => setEmployeeForm((current) => ({ ...current, department: event.target.value }))}
              value={employeeForm.department}
            />
          </label>

          <div className="access-layout">
            <fieldset>
              <legend>Board access</legend>
              <div className="check-list">
                {boards.map((board) => (
                  <label className="check-row" key={board.id}>
                    <input
                      checked={employeeForm.boardIds.includes(board.id)}
                      onChange={() => toggleBoardAccess(board.id)}
                      type="checkbox"
                    />
                    <span>{board.name}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend>Permissions</legend>
              <div className="permission-grid">
                {permissionOptions.map((permission) => (
                  <label className="check-row" key={permission.key}>
                    <input
                      checked={employeeForm.permissions.includes(permission.key)}
                      onChange={() => togglePermission(permission.key)}
                      type="checkbox"
                    />
                    <span>{permission.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <div className="form-footer">
            <p className="status-note">{provisioningMessage}</p>
            <button className="primary-button" type="submit">
              <UserPlus size={16} />
              Create credentials
            </button>
          </div>
        </form>
      </section>
    );
  }

  function renderTeamPanel() {
    return (
      <section className="insight-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">Access matrix</span>
            <h2>Team roles</h2>
          </div>
          <Users size={18} />
        </div>

        <div className="member-list">
          {team.slice(0, 5).map((member) => (
            <div className="member-row" key={member.id}>
              <Avatar employee={member} />
              <span>
                <strong>{member.fullName}</strong>
                <small>
                  {sentenceCase(member.role)} - {member.boardIds.length} boards
                </small>
              </span>
              <span className={`status-chip ${member.status}`}>{member.status}</span>
              {currentUser.role === "owner" && member.role !== "owner" && (
                <button
                  className="icon-button danger-icon"
                  onClick={() => void deleteEmployee(member.id)}
                  title={`Remove ${member.fullName}`}
                  type="button"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="owner-strip">
          <Avatar employee={ownerUser} />
          <span>
            <strong>Owner approval required</strong>
            <small>New credentials and board access are saved to the Supabase dashboard tables.</small>
          </span>
        </div>
      </section>
    );
  }

  function renderTeamDirectory() {
    return (
      <section className="directory-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">Directory</span>
            <h2>Board members</h2>
          </div>
          <Users size={18} />
        </div>

        <div className="directory-table">
          {team.map((member) => (
            <article className="directory-row" key={member.id}>
              <Avatar employee={member} />
              <span>
                <strong>{member.fullName}</strong>
                <small>{member.email}</small>
              </span>
              <span>{member.department}</span>
              <span>{sentenceCase(member.role)}</span>
              <span className={`status-chip ${member.status}`}>{member.status}</span>
              {currentUser.role === "owner" ? (
                member.role !== "owner" ? (
                  <button
                    className="icon-button danger-icon"
                    onClick={() => void deleteEmployee(member.id)}
                    title={`Remove ${member.fullName}`}
                    type="button"
                  >
                    <X size={14} />
                  </button>
                ) : (
                  <span className="directory-lock">Protected</span>
                )
              ) : (
                <span aria-hidden="true" />
              )}
            </article>
          ))}
        </div>
      </section>
    );
  }

  function renderSettingsPage() {
    return (
      <section className="page-grid">
        <section className="settings-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Workspace</span>
              <h2>Board settings</h2>
            </div>
            <Settings size={18} />
          </div>

          <div className="settings-list">
            <label>
              Active board
              <select onChange={(event) => setActiveBoardId(event.target.value)} value={activeBoard.id}>
                {boards.map((board) => (
                  <option key={board.id} value={board.id}>
                    {board.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Visibility
              <input readOnly value={sentenceCase(activeBoard.visibility)} />
            </label>
            <label>
              Client
              <input readOnly value={activeBoard.client} />
            </label>
          </div>
        </section>

        <section className="settings-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Brand</span>
              <h2>Techneed theme</h2>
            </div>
            <ShieldCheck size={18} />
          </div>
          <div className="theme-preview">
            <span />
            <strong>Dark sidebar, clean canvas, green action color, purple brand mark.</strong>
          </div>
        </section>
      </section>
    );
  }

  function renderAgentPanel() {
    return (
      <>
        <button
          className={`agent-fab ${agentOpen ? "active" : ""}`}
          onClick={() => setAgentOpen((current) => !current)}
          aria-label="Open Techneed AI agent"
          title="Open Techneed AI agent"
          type="button"
        >
          <Image src="/ai-robot.svg" alt="" width={50} height={50} unoptimized />
        </button>

        {agentOpen && (
          <aside className="agent-panel" aria-label="Techneed AI card agent">
            <header className="agent-header">
              <span className="agent-title">
                <span className="agent-avatar-mark">
                  <Image src="/ai-robot.svg" alt="" width={40} height={40} unoptimized />
                </span>
                <span>
                  <strong>Techneed AI Copilot</strong>
                  <small>Cards, moves, comments, and project updates</small>
                </span>
              </span>
              <button className="icon-button" onClick={() => setAgentOpen(false)} type="button" title="Close agent">
                <X size={16} />
              </button>
            </header>

            <div className="agent-messages">
              {agentMessages.map((message) => (
                <div className={`agent-message ${message.role} ${message.tone ?? ""}`} key={message.id}>
                  {message.body}
                </div>
              ))}
              {agentThinking && <div className="agent-message assistant">Updating the board...</div>}
            </div>

            <form className="agent-compose" onSubmit={handleAgentSubmit}>
              <input
                disabled={agentThinking}
                onChange={(event) => setAgentDraft(event.target.value)}
                placeholder="Tell Techneed AI what to change..."
                value={agentDraft}
              />
              <button className="icon-button" disabled={agentThinking} type="submit" title="Send command">
                <Send size={16} />
              </button>
            </form>
          </aside>
        )}
      </>
    );
  }

  function renderCardDrawer(card: Card) {
    const cardBoard = boards.find((board) => board.id === card.boardId);
    const moveBoardOptions = accessibleBoards.some((board) => board.id === card.boardId)
      ? accessibleBoards
      : cardBoard
        ? [cardBoard]
        : accessibleBoards;
    const cardBoardLists = lists
      .filter((list) => list.boardId === card.boardId)
      .sort((a, b) => a.position - b.position);
    const cardMemberOptions = team.filter((member) => (cardBoard?.memberIds ?? []).includes(member.id));

    return (
      <aside className="card-drawer" aria-label="Card details">
        <div className="drawer-surface">
          <div className="drawer-cover-hero" style={{ backgroundImage: card.cover }}>
            <button className="icon-button drawer-close" onClick={() => setSelectedCardId(null)} type="button" title="Close details">
              <X size={18} />
            </button>
          </div>

          <div className="drawer-content-grid">
            <section className="drawer-main">
              <header className="drawer-header">
                <span className={`priority ${card.priority}`}>{card.priority}</span>
                <label className="drawer-title-field">
                  Card title
                  <textarea
                    onChange={(event) => updateCard(card.id, { title: event.target.value })}
                    rows={1}
                    value={card.title}
                  />
                </label>
              </header>

              <div className="drawer-meta-strip">
                <span>
                  <Clock size={15} />
                  {formatDate(card.dueDate)}
                </span>
              </div>

              <div className="drawer-section description-section">
                <label>
                  <span>
                    <FileText size={16} />
                    Description
                  </span>
                  <textarea
                    onChange={(event) => updateCard(card.id, { description: event.target.value })}
                    value={card.description}
                  />
                </label>
              </div>

              <div className="drawer-section comments-section">
                <div className="progress-heading">
                  <span>
                    <MessageSquare size={16} />
                    Comments
                  </span>
                </div>
                <div className="comment-compose">
                  <input
                    onChange={(event) => setCommentDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        addComment(card);
                      }
                    }}
                    placeholder="Write a comment"
                    value={commentDraft}
                  />
                  <button className="icon-button" onClick={() => addComment(card)} type="button" title="Add comment">
                    <Plus size={16} />
                  </button>
                </div>
                <div className="comment-list">
                  {card.comments.map((comment) => {
                    const author = team.find((member) => member.id === comment.authorId);
                    return (
                      <article className="comment" key={comment.id}>
                        {author && <Avatar employee={author} />}
                        <div className="comment-body">
                          <div className="comment-header">
                            <span>
                              <strong>{author?.fullName ?? "Team member"}</strong>
                              <small>{formatDateTime(comment.createdAt)}</small>
                            </span>
                            {canManageComment(comment) && (
                              <span className="comment-actions">
                                <button onClick={() => beginEditComment(comment)} type="button">
                                  Edit
                                </button>
                                <button onClick={() => deleteComment(card, comment.id)} type="button">
                                  Delete
                                </button>
                              </span>
                            )}
                          </div>

                          {editingCommentId === comment.id ? (
                            <div className="comment-edit-box">
                              <textarea
                                autoFocus
                                onChange={(event) => setEditingCommentDraft(event.target.value)}
                                value={editingCommentDraft}
                              />
                              <span className="comment-edit-actions">
                                <button onClick={() => saveCommentEdit(card, comment.id)} type="button">
                                  Save
                                </button>
                                <button onClick={cancelCommentEdit} type="button">
                                  Cancel
                                </button>
                              </span>
                            </div>
                          ) : (
                            <p>{comment.body}</p>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            </section>

            <aside className="drawer-sidebar">
              <section className="drawer-section">
                <div className="progress-heading">
                  <span>
                    <Users size={16} />
                    Members
                  </span>
                </div>
                <div className="avatar-stack">
                  {cardMemberOptions.map((employee) => (
                    <button
                      className={`member-token ${card.assigneeIds.includes(employee.id) ? "assigned" : ""}`}
                      key={employee.id}
                      onClick={() => toggleCardMember(card, employee.id)}
                      title={`${card.assigneeIds.includes(employee.id) ? "Remove" : "Add"} ${employee.fullName}`}
                      type="button"
                    >
                      <Avatar employee={employee} />
                      {card.assigneeIds.includes(employee.id) ? <X size={12} /> : <Plus size={12} />}
                    </button>
                  ))}
                </div>
              </section>

              <section className="drawer-section move-card-panel">
                <div className="progress-heading">
                  <span>
                    <ArrowUpRight size={16} />
                    Move card
                  </span>
                </div>
                <label>
                  Board
                  <select
                    onChange={(event) => {
                      const nextList = lists
                        .filter((list) => list.boardId === event.target.value)
                        .sort((a, b) => a.position - b.position)[0];

                      if (nextList) {
                        moveCardToList(card.id, nextList.id);
                      }
                    }}
                    value={card.boardId}
                  >
                    {moveBoardOptions.map((board) => (
                      <option key={board.id} value={board.id}>
                        {board.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  List
                  <select onChange={(event) => moveCardToList(card.id, event.target.value)} value={card.listId}>
                    {cardBoardLists.map((list) => (
                      <option key={list.id} value={list.id}>
                        {list.title}
                      </option>
                    ))}
                  </select>
                </label>
              </section>

              <section className="drawer-section">
                <div className="progress-heading">
                  <span>
                    <ImageIcon size={16} />
                    Cover
                  </span>
                </div>
                <div className="cover-picker" aria-label="Choose card cover">
                  {coverOptions.map((cover) => (
                    <button
                      aria-label={`Apply ${cover.name} cover`}
                      className={cover.value === card.cover ? "active" : ""}
                      key={cover.id}
                      onClick={() => updateCard(card.id, { cover: cover.value })}
                      style={{ backgroundImage: cover.value }}
                      title={cover.name}
                      type="button"
                    />
                  ))}
                </div>
              </section>

              <div className="drawer-grid single">
                <label>
                  Due date
                  <input
                    onChange={(event) => updateCard(card.id, { dueDate: event.target.value })}
                    type="date"
                    value={card.dueDate}
                  />
                </label>
                <label>
                  Priority
                  <select
                    onChange={(event) => updateCard(card.id, { priority: event.target.value as Card["priority"] })}
                    value={card.priority}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </label>
              </div>

              <section className="drawer-section">
                <div className="progress-heading">
                  <span>
                    <Paperclip size={16} />
                    Attachments
                  </span>
                </div>
                <div className="attachment-list">
                  {card.attachments.length === 0 && <small>No attachments</small>}
                  {card.attachments.map((attachment) => (
                    <a href={attachment.url} key={attachment.id}>
                      <FileText size={16} />
                      {attachment.name}
                    </a>
                  ))}
                </div>
              </section>

              <section className="drawer-section">
                <div className="progress-heading">
                  <span>
                    <Activity size={16} />
                    Activity
                  </span>
                </div>
                <div className="activity-list">
                  {card.activity.map((item, index) => (
                    <span key={`${item}-${index}`}>{item}</span>
                  ))}
                </div>
              </section>
              {currentUser.role === "owner" ? (
                <button className="danger-button" onClick={() => deleteCard(card.id)} type="button">
                  Delete card
                </button>
              ) : (
                <small className="owner-only-note">Only the owner can delete cards.</small>
              )}
            </aside>
          </div>
        </div>
      </aside>
    );
  }
}

function Metric({
  icon: Icon,
  label,
  tone,
  value
}: {
  icon: typeof Columns3;
  label: string;
  tone: "green" | "blue" | "amber" | "violet";
  value: string;
}) {
  return (
    <div className={`metric ${tone}`}>
      <span className="metric-icon">
        <Icon size={17} />
      </span>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

const avatarPalette = ["#1f7a8c", "#7c3aed", "#dc6b19", "#09845a", "#b83280", "#2f5dd2", "#6f4e37", "#1f2937"];

function avatarColor(seed: string) {
  const index = seed.split("").reduce((total, char) => total + char.charCodeAt(0), 0) % avatarPalette.length;
  return avatarPalette[index];
}

function Avatar({ employee }: { employee: Employee }) {
  return (
    <span className="avatar" style={{ "--avatar-color": avatarColor(employee.id) } as CSSProperties} title={employee.fullName}>
      {employee.avatar}
    </span>
  );
}

function initials(name: string) {
  const letters = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return letters || "TN";
}

function sentenceCase(value: string) {
  return value.slice(0, 1).toUpperCase() + value.slice(1);
}

function sectionTitle(section: ActiveSection) {
  const titles: Record<ActiveSection, string> = {
    dashboard: "Task Board",
    analytics: "Owner Analytics",
    access: "Access Control",
    team: "Team Directory",
    settings: "Workspace Settings"
  };

  return titles[section];
}

function formatDate(value: string) {
  return format(parseISO(value), "MMM d");
}

function formatDateTime(value: string) {
  return format(parseISO(value), "MMM d, h:mm a");
}
