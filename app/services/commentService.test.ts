import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import {
  courses,
  enrollments,
  lessonComments,
  lessons,
  modules,
  users,
  UserRole,
} from "~/db/schema";

let testDb: ReturnType<typeof createTestDb>;
let base: ReturnType<typeof seedBaseData>;
let lessonId: number;
vi.mock("~/db", () => ({
  get db() {
    return testDb;
  },
}));
import {
  addLessonComment,
  getLessonComments,
  saveOwnerResponse,
} from "./commentService";

beforeEach(() => {
  testDb = createTestDb();
  base = seedBaseData(testDb);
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
  testDb
    .insert(enrollments)
    .values({ userId: base.user.id, courseId: base.course.id })
    .run();
});

const post = (body: unknown = "A question") =>
  addLessonComment(base.user.id, base.course.id, lessonId, body);
const list = (userId = base.user.id, before?: number) =>
  getLessonComments(userId, base.course.id, lessonId, before);
const respond = (
  commentId: number,
  body: unknown,
  userId = base.instructor.id
) => saveOwnerResponse(userId, base.course.id, lessonId, commentId, body);

function expectStatus(fn: () => unknown, status: number) {
  try {
    fn();
    throw new Error("Expected access rejection");
  } catch (error) {
    expect(error).toMatchObject({ init: { status } });
  }
}

describe("lesson comments", () => {
  it("allows multiple plain-text comments and un-enrolled owner posts", () => {
    post(" <script>alert(1)</script>\n**plain text** ");
    post("Another comment");
    addLessonComment(
      base.instructor.id,
      base.course.id,
      lessonId,
      "From owner"
    );
    expect(list().comments.map((c) => c.body)).toEqual([
      "From owner",
      "Another comment",
      "<script>alert(1)</script>\n**plain text**",
    ]);
    expect(list(base.instructor.id).comments).toHaveLength(3);
  });

  it("rejects outsiders, including other instructors and admins", () => {
    for (const role of [
      UserRole.Student,
      UserRole.Instructor,
      UserRole.Admin,
    ]) {
      const outsider = testDb
        .insert(users)
        .values({
          name: "Outsider",
          email: `outsider-${role}@example.com`,
          role,
        })
        .returning()
        .get();
      expectStatus(() => list(outsider.id), 403);
      expectStatus(
        () => addLessonComment(outsider.id, base.course.id, lessonId, "No"),
        403
      );
    }
  });

  it("keeps comments after unenrollment while revoking read/write access", () => {
    post();
    testDb
      .delete(enrollments)
      .where(eq(enrollments.userId, base.user.id))
      .run();
    expectStatus(() => list(), 403);
    expectStatus(() => post(), 403);
    expect(list(base.instructor.id).comments).toHaveLength(1);
  });

  it("allows only the owner to create and edit one response, preserving original comment", () => {
    post("Original");
    const id = list().comments[0].id;
    expectStatus(() => respond(id, "Student reply", base.user.id), 403);
    respond(id, "First response");
    respond(id, "Edited response");
    expect(list().comments[0]).toMatchObject({
      body: "Original",
      response: "Edited response",
    });
    expect(testDb.select().from(lessonComments).all()).toHaveLength(1);
  });

  it("rejects cross-course lessons and cross-lesson responses", () => {
    post();
    const id = list().comments[0].id;
    const otherCourse = testDb
      .insert(courses)
      .values({ ...base.course, id: undefined, slug: "other" })
      .returning()
      .get();
    expectStatus(
      () => getLessonComments(base.instructor.id, otherCourse.id, lessonId),
      404
    );
    expectStatus(
      () =>
        addLessonComment(
          base.instructor.id,
          otherCourse.id,
          lessonId,
          "Wrong course"
        ),
      404
    );
    const mod = testDb
      .insert(modules)
      .values({ courseId: base.course.id, title: "Other", position: 2 })
      .returning()
      .get();
    const otherLesson = testDb
      .insert(lessons)
      .values({ moduleId: mod.id, title: "Other", position: 1 })
      .returning()
      .get();
    expectStatus(
      () =>
        saveOwnerResponse(
          base.instructor.id,
          base.course.id,
          otherLesson.id,
          id,
          "Wrong lesson"
        ),
      404
    );
  });

  it("validates comments and responses on the server", () => {
    for (const invalid of ["", " \n ", "x".repeat(2001), null, 42])
      expect(post(invalid)).toHaveProperty("error");
    expect(post("x".repeat(2000))).toEqual({ saved: true });
    const id = list().comments[0].id;
    respond(id, "Valid");
    expect(respond(id, " ")).toHaveProperty("error");
    expect(list().comments[0].response).toBe("Valid");
  });

  it("paginates newest first without duplicates even when a comment arrives between pages", () => {
    for (let i = 0; i < 25; i++) post(`Comment ${i}`);
    const first = list();
    expect(first.comments).toHaveLength(20);
    expect(first.hasMore).toBe(true);
    expect(first.comments[0].body).toBe("Comment 24");
    post("New arrival");
    const second = list(base.user.id, first.comments.at(-1)!.id);
    expect(second.comments.map((c) => c.body)).toEqual([
      "Comment 4",
      "Comment 3",
      "Comment 2",
      "Comment 1",
      "Comment 0",
    ]);
    expect(second.hasMore).toBe(false);
  });
});
