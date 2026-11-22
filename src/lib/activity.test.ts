import { test } from "node:test";
import assert from "node:assert/strict";
import { activityDescription, activityCutoff, isWithinActivityWindow, summarizeActivity } from "./activity.ts";

const now = new Date("2026-11-22T12:00:00.000Z");

test("monitoramento considera exatamente as últimas 24 horas", () => {
  assert.equal(activityCutoff(now), "2026-11-21T12:00:00.000Z");
  assert.equal(isWithinActivityWindow("2026-11-21T12:00:00.000Z", now), true);
  assert.equal(isWithinActivityWindow("2026-11-21T11:59:59.999Z", now), false);
});

test("resumo separa alunos ativos, páginas abertas e ações", () => {
  const events = [
    { user_id: "aluno-1", event_type: "page_view" },
    { user_id: "aluno-1", event_type: "notebook_save" },
    { user_id: "aluno-2", event_type: "page_view" },
  ];
  assert.deepEqual(summarizeActivity(events), { activeUsers: 2, pageViews: 2, actions: 1 });
});

test("histórico descreve páginas em português sem expor textos privados", () => {
  const event = { event_type: "page_view", path: "/cadernos/123", details: { conteudo: "anotação secreta" } };
  assert.equal(activityDescription(event), "Abriu um caderno");
  assert.equal(activityDescription(event).includes("anotação secreta"), false);
});
