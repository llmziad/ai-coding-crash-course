import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import { enrollments, lessons, modules, lessonComments } from "~/db/schema";

let testDb: ReturnType<typeof createTestDb>;
let base: ReturnType<typeof seedBaseData>;
let userId: number | null;
let blocked = false;
let lessonId: number;
vi.mock("~/db", () => ({
  get db() {
    return testDb;
  },
}));
vi.mock("~/lib/session", () => ({ getCurrentUserId: async () => userId }));
vi.mock("~/lib/country.server", () => ({ resolveCountry: async () => "US" }));
vi.mock("~/lib/ppp", () => ({
  checkPppAccess: () => ({ blocked }),
  COUNTRIES: [],
}));
import { action } from "./courses.$slug.lessons.$lessonId";

beforeEach(() => {
  testDb = createTestDb();
  base = seedBaseData(testDb);
  userId = base.user.id;
  blocked = false;
  testDb.insert(enrollments).values({ userId, courseId: base.course.id }).run();
  const mod = testDb
    .insert(modules)
    .values({ courseId: base.course.id, title: "Module", position: 1 })
    .returning()
    .get();
  lessonId = testDb
    .insert(lessons)
    .values({ moduleId: mod.id, title: "Lesson", position: 1 })
    .returning()
    .get().id;
});

function submit(fields: Record<string, string>, id = lessonId) {
  return action({
    request: new Request("http://localhost/lesson", {
      method: "POST",
      body: new URLSearchParams(fields),
    }),
    params: { slug: base.course.slug, lessonId: String(id) },
    context: {},
  } as Parameters<typeof action>[0]);
}

describe("lesson comment actions", () => {
  it("posts comments and rejects edit/delete intents", async () => {
    await expect(
      submit({ intent: "add-comment", body: "Permanent" })
    ).resolves.toEqual({ saved: true });
    for (const intent of ["edit-comment", "delete-comment"]) {
      await expect(
        submit({ intent, commentId: "1", body: "Changed" })
      ).rejects.toMatchObject({ init: { status: 400 } });
    }
    expect(testDb.select().from(lessonComments).all()[0].body).toBe(
      "Permanent"
    );
  });

  it("rejects unauthenticated posts and access-restricted students", async () => {
    userId = null;
    await expect(
      submit({ intent: "add-comment", body: "No" })
    ).rejects.toMatchObject({ init: { status: 401 } });
    userId = base.user.id;
    blocked = true;
    await expect(
      submit({ intent: "add-comment", body: "No" })
    ).rejects.toMatchObject({ init: { status: 403 } });
    await expect(
      submit({ intent: "load-comments", before: "10" })
    ).rejects.toMatchObject({ init: { status: 403 } });
  });

  it("validates lesson, response target, and pagination cursor", async () => {
    await expect(
      submit({ intent: "add-comment", body: "No" }, 999)
    ).rejects.toMatchObject({ init: { status: 404 } });
    await expect(
      submit({ intent: "load-comments", before: "-1" })
    ).rejects.toMatchObject({ init: { status: 400 } });
    await submit({ intent: "add-comment", body: "Question" });
    await expect(
      submit({ intent: "save-response", commentId: "1", body: "No" })
    ).rejects.toMatchObject({ init: { status: 403 } });
    userId = base.instructor.id;
    await expect(
      submit({ intent: "save-response", commentId: "1", body: "Owner answer" })
    ).resolves.toEqual({ saved: true });
    await expect(
      submit({ intent: "save-response", commentId: "999", body: "Missing" })
    ).rejects.toMatchObject({ init: { status: 404 } });
  });
});
