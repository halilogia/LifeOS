import { getTranslation } from "@/utils/i18n.js";
import type { AIResponseData } from "./types.js";
import type { INoteRepository } from "@/domain/repositories/INoteRepository.js";
import type { ITodoRepository } from "@/domain/repositories/ITodoRepository.js";
import type { IMemoryRepository } from "@/domain/repositories/IMemoryRepository.js";
import type { Todo } from "@/domain/entities/Todo.js";
import type { Language } from "@/domain/value-objects/Language.js";
import { formatMemoryUpdate } from "@/domain/constants/memoryConstants.js";
import { logger } from "@/utils/logger.js";
import { aiFeatureRegistry } from "./registry/index.js";
import type { AiActionExecutionContext } from "./registry/types.js";

/**
 * Automatically execute structured AI actions (create tasks, add notes, update memory, etc.).
 */
export async function executeAIAction(
  aiResult: AIResponseData,
  lang: string = "tr",
  todoRepo: ITodoRepository,
  noteRepo: INoteRepository,
  memoryRepo: IMemoryRepository,
): Promise<void> {
  if (!aiResult.action || aiResult.action === "none") {
    return;
  }

  // 0. Extensible AI Feature Registry dynamic routing
  const regMatch = aiFeatureRegistry.getAction(aiResult.action);
  if (regMatch) {
    const execCtx: AiActionExecutionContext = {
      lang,
      todoRepo,
      noteRepo,
      memoryRepo,
    };
    await aiFeatureRegistry.executeAction(
      aiResult.action,
      (aiResult.params as Record<string, unknown>) || {},
      execCtx,
    );
    return;
  }

  // 1. Single Task Creation
  if (aiResult.action === "create_task" && aiResult.params?.text) {
    const todos = await todoRepo.getAll();
    const newTodo: Todo = {
      id: `task-${Date.now()}`,
      text: String(aiResult.params?.text ?? ""),
      completed: false,
      repeat: String(aiResult.params?.repeat ?? "none") as Todo["repeat"],
      dueDate: String(aiResult.params?.dueDate ?? ""),
      status: "todo",
      category: String(aiResult.params?.category ?? "general"),
      lastCompletedDate: null,
    };
    todos.unshift(newTodo);
    await todoRepo.saveAll(todos);
    logger.info(`[actionExecutor] Created task: "${newTodo.text}"`);
  }

  // 2. Batch Task Creation (e.g. from study plans or reading calendars)
  else if (
    aiResult.action === "batch_create_tasks" &&
    Array.isArray(aiResult.params?.tasks)
  ) {
    const rawTasks = aiResult.params.tasks as Array<Record<string, unknown>>;
    const todos = await todoRepo.getAll();
    const newTodos: Todo[] = [];
    const now = Date.now();

    for (let i = 0; i < rawTasks.length; i++) {
      const task = rawTasks[i];
      const text = String(task.text ?? "").trim();
      if (text) {
        newTodos.push({
          id: `task-${now}-${i}`,
          text,
          completed: false,
          repeat: String(task.repeat ?? "none") as Todo["repeat"],
          dueDate: String(task.dueDate ?? ""),
          status: "todo",
          category: String(task.category ?? "general"),
          lastCompletedDate: null,
        });
      }
    }

    if (newTodos.length > 0) {
      await todoRepo.saveAll([...newTodos, ...todos]);
      logger.info(`[actionExecutor] Batch created ${newTodos.length} tasks`);
    }
  }

  // 3. Add Note / Diary / Cornell Note
  else if (aiResult.action === "add_note" && aiResult.params?.note_content) {
    await handleAddNoteFromAI(
      (String(aiResult.params.note_type) || "note") as
        "note" | "diary" | "cornell",
      aiResult.params.note_content as string,
      lang,
      noteRepo,
      aiResult.params.note_title as string,
      aiResult.params.note_cues as string,
      aiResult.params.note_summary as string,
    );
  }

  // 4. Update Personal Memory
  else if (
    aiResult.action === "update_memory" &&
    aiResult.params?.memory_fact
  ) {
    await handleUpdateMemoryFromAI(
      String(aiResult.params.memory_fact),
      memoryRepo,
      lang as Language,
    );
  }
}

/** Append a note (diary, cornell, or plain note) to the notes list. */
export async function handleAddNoteFromAI(
  type: "note" | "diary" | "cornell",
  content: string,
  lang: string,
  noteRepo: INoteRepository,
  title?: string,
  cues?: string,
  summary?: string,
): Promise<void> {
  const currentNotes = await noteRepo.getAll();
  const t = getTranslation(lang as Language);
  const formattedDate = new Date().toLocaleDateString(
    lang === "tr" ? "tr-TR" : "en-US",
  );
  const defaultTitle =
    title ||
    (type === "diary"
      ? t.note_diary_title.replace("{date}", formattedDate)
      : type === "cornell"
        ? t.note_cornell_title.replace("{date}", formattedDate)
        : t.note_title.replace("{date}", formattedDate));

  currentNotes.push({
    id: crypto.randomUUID(),
    title: defaultTitle,
    content: content,
    type: type,
    cues: cues || "",
    summary: summary || "",
    createdAt: new Date().toISOString(),
  });
  await noteRepo.saveAll(currentNotes);
}

/** Append a new learned personal memory fact. */
export async function handleUpdateMemoryFromAI(
  newFact: string,
  memoryRepo: IMemoryRepository,
  lang: Language = "tr",
): Promise<void> {
  if (!newFact || !newFact.trim()) {
    return;
  }

  const currentMemory = await memoryRepo.getMemory();
  const dateStr = new Date().toLocaleDateString(
    lang === "tr" ? "tr-TR" : "en-US",
  );
  const cleanFact = `- [${dateStr}] ${newFact.trim()}`;

  const updatedMemory = formatMemoryUpdate(currentMemory, cleanFact, lang);
  await memoryRepo.setMemory(updatedMemory);
}

