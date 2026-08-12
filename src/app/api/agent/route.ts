import { NextRequest, NextResponse } from "next/server";
import { RunnableLambda } from "@langchain/core/runnables";
import type { Board, Card, Employee, Label, List } from "@/types/project";

type AgentPayload = {
  command?: string;
  user?: Pick<Employee, "id" | "fullName" | "role" | "permissions">;
  board?: Pick<Board, "id" | "name" | "description">;
  lists?: Array<Pick<List, "id" | "title">>;
  cards?: Array<Pick<Card, "id" | "title" | "description" | "listId" | "priority" | "dueDate" | "labelIds">>;
  labels?: Array<Pick<Label, "id" | "name">>;
  selectedCardId?: string | null;
};

export type AgentAction = {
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

const defaultAction: AgentAction = {
  action: "none",
  reply: "I can help create, update, move, and owner-delete cards. Tell me what to change.",
  targetCardId: null,
  targetListId: null,
  title: null,
  description: null,
  comment: null,
  appendDescription: false,
  priority: null,
  dueDate: null,
  labelIds: null
};

export async function POST(request: NextRequest) {
  let payload: AgentPayload;

  try {
    payload = (await request.json()) as AgentPayload;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const command = payload.command?.trim();
  if (!command) {
    return NextResponse.json({ action: defaultAction });
  }

  const availableCardIds = new Set((payload.cards ?? []).map((card) => card.id));
  const availableListIds = new Set((payload.lists ?? []).map((list) => list.id));
  const availableLabelIds = new Set((payload.labels ?? []).map((label) => label.id));
  const agentPayload = {
    command,
    currentUser: payload.user,
    activeBoard: payload.board,
    selectedCardId: payload.selectedCardId,
    lists: payload.lists ?? [],
    labels: payload.labels ?? [],
    cards: payload.cards ?? []
  };

  try {
    const response = await requestAgentModelAction(agentPayload);
    const parsed = parseAgentAction(response.content);
    const guarded = guardAgentAction(parsed, {
      availableCardIds,
      availableListIds,
      availableLabelIds,
      isOwner: payload.user?.role === "owner"
    });

    return NextResponse.json({ action: guarded, model: response.model });
  } catch (error) {
    const message = error instanceof Error ? error.message : "AI agent request failed.";
    return NextResponse.json(
      { error: message },
      { status: 503 }
    );
  }
}

async function requestAgentModelAction(payload: Record<string, unknown>) {
  const apiKey = process.env.OLLAMA_API_KEY;
  const baseUrl = (process.env.OLLAMA_BASE_URL || "http://localhost:11434").replace(/\/$/, "");
  const preferredModel = process.env.OLLAMA_MODEL || "gpt-oss:20b";
  const isLocalOllama = isLocalOllamaUrl(baseUrl);

  if (!apiKey && !isLocalOllama) {
    throw new Error("OLLAMA_API_KEY is not configured for hosted Ollama.");
  }

  const ollamaAgent = RunnableLambda.from(async (input: Record<string, unknown>) => {
    const response = await requestOllamaAction({
      baseUrl,
      apiKey,
      models: uniqueModels([preferredModel, "gpt-oss:20b", "gpt-oss:120b"]),
      payload: input
    });

    if (!response.ok) {
      throw new Error(response.error || "Ollama agent model request failed.");
    }

    return response;
  }).withConfig({
      runName: "Techneed card agent",
      tags: ["techneed-dashboard", "card-agent"],
      metadata: {
        provider: "ollama",
        model: preferredModel,
        source: "techneed-dashboard"
      }
    });

  return ollamaAgent.invoke(payload);
}

async function requestOllamaAction({
  baseUrl,
  apiKey,
  models,
  payload
}: {
  baseUrl: string;
  apiKey?: string;
  models: string[];
  payload: Record<string, unknown>;
}): Promise<{ ok: true; content: string; model: string } | { ok: false; error: string }> {
  let lastError = "";

  for (const model of models) {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
      },
      body: JSON.stringify({
        model,
        stream: false,
        format: "json",
        messages: [
          {
            role: "system",
            content: buildSystemPrompt()
          },
          {
            role: "user",
            content: JSON.stringify(payload)
          }
        ]
      })
    });

    if (response.ok) {
      const data = (await response.json()) as { message?: { content?: string }; response?: string };
      return {
        ok: true,
        content: data.message?.content ?? data.response ?? "",
        model
      };
    }

    const errorText = await response.text().catch(() => "");
    lastError = errorText || `Model ${model} failed.`;

    if (!/model .*not found/i.test(lastError)) {
      break;
    }
  }

  return { ok: false, error: lastError };
}

function isLocalOllamaUrl(value?: string) {
  const baseUrl = value || "http://localhost:11434";
  return baseUrl.includes("localhost") || baseUrl.includes("127.0.0.1");
}

function uniqueModels(models: string[]) {
  return Array.from(new Set(models.filter(Boolean)));
}

function buildSystemPrompt() {
  return [
    "You are Techneed AI, a project management agent inside a Trello-style dashboard.",
    "Understand natural language, Roman Urdu, and English. Always answer the user in reply.",
    "Return one card action as strict JSON only.",
    "If the user asks a general question, status question, count question, or asks what you can do, return action none and answer directly in reply using the provided board data.",
    "Use only ids from the provided cards/lists/labels. Never invent targetCardId, targetListId, or labelIds.",
    "If the user says current, selected, this card, or open card, use selectedCardId when available.",
    "Allowed actions: create, update, move, comment, delete, none.",
    "For create: choose targetListId, title, optional description, priority, dueDate, labelIds.",
    "For update: choose targetCardId and any of title, description, appendDescription, priority, dueDate, labelIds.",
    "For move: choose targetCardId and targetListId.",
    "For comment: choose targetCardId and put the exact comment text in comment. Use comment when the user says comment, note, remark, feedback, or asks to add something to comments/activity.",
    "If the user asks for a move/update and a comment in the same sentence, return the primary action as move or update and also populate comment with the exact comment text.",
    "Example: 'Dashboard screen wireframes mai completed comment krdo or review m daaldo' means action move, targetListId Review, comment completed.",
    "For delete: choose targetCardId only when the request clearly asks to delete/remove a card.",
    "Deletion is owner-only. If currentUser.role is not owner, return action none and explain that only owner can delete.",
    "If no safe action is possible, action must be none and reply must still helpfully explain what is missing.",
    "Return JSON with exactly these keys: action, reply, targetCardId, targetListId, title, description, comment, appendDescription, priority, dueDate, labelIds."
  ].join("\n");
}

function parseAgentAction(content: string): AgentAction {
  const trimmed = content.trim();
  const jsonText = trimmed.match(/```json\s*([\s\S]*?)```/i)?.[1] ?? trimmed.match(/\{[\s\S]*\}/)?.[0] ?? trimmed;

  try {
    const parsed = JSON.parse(jsonText) as Partial<AgentAction>;
    return {
      ...defaultAction,
      ...parsed,
      action: isAction(parsed.action) ? parsed.action : "none",
      appendDescription: Boolean(parsed.appendDescription)
    };
  } catch {
    return {
      ...defaultAction,
      reply: "I understood the request, but could not convert it into a safe board action."
    };
  }
}

function guardAgentAction(
  action: AgentAction,
  context: {
    availableCardIds: Set<string>;
    availableListIds: Set<string>;
    availableLabelIds: Set<string>;
    isOwner: boolean;
  }
) {
  const guarded: AgentAction = {
    ...defaultAction,
    ...action,
    targetCardId:
      action.targetCardId && context.availableCardIds.has(action.targetCardId) ? action.targetCardId : null,
    targetListId:
      action.targetListId && context.availableListIds.has(action.targetListId) ? action.targetListId : null,
    priority: isPriority(action.priority) ? action.priority : null,
    labelIds: action.labelIds?.filter((labelId) => context.availableLabelIds.has(labelId)) ?? null
  };

  if (guarded.action === "delete" && !context.isOwner) {
    return {
      ...defaultAction,
      reply: "Only the owner can delete cards. I can still help create, update, or move cards."
    };
  }

  if (
    (guarded.action === "update" || guarded.action === "move" || guarded.action === "comment" || guarded.action === "delete") &&
    !guarded.targetCardId
  ) {
    return {
      ...defaultAction,
      reply: "I could not safely match the card. Mention the card title or open the card first."
    };
  }

  if (guarded.action === "comment" && !guarded.comment?.trim() && !guarded.description?.trim()) {
    return {
      ...defaultAction,
      reply: "I found the card, but I need the comment text before I can add it."
    };
  }

  if ((guarded.action === "create" || guarded.action === "move") && !guarded.targetListId) {
    return {
      ...defaultAction,
      reply: "I could not safely match the list. Mention Backlog, Planning, QA, Done, or another visible list."
    };
  }

  return guarded;
}

function isAction(value: unknown): value is AgentAction["action"] {
  return value === "create" || value === "update" || value === "move" || value === "comment" || value === "delete" || value === "none";
}

function isPriority(value: unknown): value is Card["priority"] {
  return value === "low" || value === "medium" || value === "high" || value === "urgent";
}
