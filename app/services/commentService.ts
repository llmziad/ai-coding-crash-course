import { and, desc, eq, lt } from "drizzle-orm";
import { data } from "react-router";
import { z } from "zod";
import { db } from "~/db";
import { courses, lessons, modules, lessonComments, users } from "~/db/schema";
import { isUserEnrolled } from "./enrollmentService";

const bodySchema = z
  .string()
  .trim()
  .min(1, "Enter some text.")
  .max(2000, "Use 2,000 characters or fewer.");

export function requireCommentAccess(
  userId: number,
  courseId: number,
  lessonId: number
) {
  const context = db
    .select({ ownerId: courses.instructorId })
    .from(lessons)
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .innerJoin(courses, eq(modules.courseId, courses.id))
    .where(and(eq(lessons.id, lessonId), eq(courses.id, courseId)))
    .get();
  if (!context) throw data("Lesson not found in this course", { status: 404 });
  const isOwner = context.ownerId === userId;
  if (!isOwner && !isUserEnrolled(userId, courseId)) {
    throw data("Course enrollment required", { status: 403 });
  }
  return { isOwner };
}

export function getLessonComments(
  userId: number,
  courseId: number,
  lessonId: number,
  before?: number
) {
  requireCommentAccess(userId, courseId, lessonId);
  const rows = db
    .select({
      id: lessonComments.id,
      userId: lessonComments.userId,
      authorName: users.name,
      body: lessonComments.body,
      createdAt: lessonComments.createdAt,
      response: lessonComments.response,
      respondedAt: lessonComments.respondedAt,
    })
    .from(lessonComments)
    .innerJoin(users, eq(lessonComments.userId, users.id))
    .where(
      and(
        eq(lessonComments.lessonId, lessonId),
        before ? lt(lessonComments.id, before) : undefined
      )
    )
    .orderBy(desc(lessonComments.id))
    .limit(21)
    .all();
  return { comments: rows.slice(0, 20), hasMore: rows.length > 20 };
}

export function addLessonComment(
  userId: number,
  courseId: number,
  lessonId: number,
  body: unknown
) {
  requireCommentAccess(userId, courseId, lessonId);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  db.insert(lessonComments)
    .values({ userId, lessonId, body: parsed.data })
    .run();
  return { saved: true as const };
}

export function saveOwnerResponse(
  userId: number,
  courseId: number,
  lessonId: number,
  commentId: number,
  body: unknown
) {
  const { isOwner } = requireCommentAccess(userId, courseId, lessonId);
  if (!isOwner)
    throw data("Only the course owner can respond", { status: 403 });
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const updated = db
    .update(lessonComments)
    .set({ response: parsed.data, respondedAt: new Date().toISOString() })
    .where(
      and(
        eq(lessonComments.id, commentId),
        eq(lessonComments.lessonId, lessonId)
      )
    )
    .returning({ id: lessonComments.id })
    .get();
  if (!updated) throw data("Comment not found in this lesson", { status: 404 });
  return { saved: true as const };
}
