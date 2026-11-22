import { test } from "node:test";
import assert from "node:assert/strict";
import { moveByOne, orderedPlaylistVideos, youtubeEmbed, type CoursePlaylistItem } from "./courses.ts";

const items = [{ id: "1" }, { id: "2" }, { id: "3" }];

test("vídeo pode subir uma posição na playlist", () => {
  assert.deepEqual(moveByOne(items, "2", -1).map((item) => item.id), ["2", "1", "3"]);
});

test("vídeo pode descer uma posição sem sair dos limites", () => {
  assert.deepEqual(moveByOne(items, "2", 1).map((item) => item.id), ["1", "3", "2"]);
  assert.deepEqual(moveByOne(items, "3", 1).map((item) => item.id), ["1", "2", "3"]);
});

test("cada playlist mantém somente seus vídeos na ordem escolhida", () => {
  const entries = [
    { id: "a", playlist_id: "p1", curso_id: "c1", position: 2, created_at: "2026-01-01" },
    { id: "b", playlist_id: "p2", curso_id: "c2", position: 1, created_at: "2026-01-01" },
    { id: "c", playlist_id: "p1", curso_id: "c3", position: 1, created_at: "2026-01-01" },
  ] as CoursePlaylistItem[];
  assert.deepEqual(orderedPlaylistVideos(entries, "p1").map((item) => item.id), ["c", "a"]);
});

test("links comuns do YouTube continuam válidos", () => {
  assert.equal(youtubeEmbed("https://youtu.be/dQw4w9WgXcQ"), "https://www.youtube.com/embed/dQw4w9WgXcQ");
  assert.equal(youtubeEmbed("https://example.com/video"), null);
});
