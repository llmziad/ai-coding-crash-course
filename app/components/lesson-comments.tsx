import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { Button } from "~/components/ui/button";
import type { getLessonComments } from "~/services/commentService";

type Page = ReturnType<typeof getLessonComments>;
type Comment = Page["comments"][number];
type Result = { saved?: boolean; error?: string; commentPage?: Page };

function CommentForm({ comment }: { comment?: Comment }) {
  const fetcher = useFetcher<Result>();
  const form = useRef<HTMLFormElement>(null);
  const [editing, setEditing] = useState(false);
  const [savedResponse, setSavedResponse] = useState(comment?.response ?? null);
  const submitted = useRef("");
  const busy = fetcher.state !== "idle";

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.saved) {
      if (comment) {
        setSavedResponse(submitted.current);
        setEditing(false);
      } else {
        form.current?.reset();
      }
    }
  }, [fetcher.state, fetcher.data, comment?.id]);

  if (comment && !editing) {
    return (
      <div className="mt-3 border-l-2 pl-4">
        {savedResponse && (
          <>
            <p className="mb-1 text-sm font-medium">Course owner response</p>
            <p className="whitespace-pre-wrap break-words text-sm">
              {savedResponse}
            </p>
          </>
        )}
        <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
          {savedResponse ? "Edit response" : "Respond"}
        </Button>
      </div>
    );
  }

  return (
    <fetcher.Form
      method="post"
      ref={form}
      className="space-y-3"
      onSubmit={(event) => {
        submitted.current = String(
          new FormData(event.currentTarget).get("body") ?? ""
        ).trim();
      }}
    >
      <input
        type="hidden"
        name="intent"
        value={comment ? "save-response" : "add-comment"}
      />
      {comment && <input type="hidden" name="commentId" value={comment.id} />}
      <label className="block text-sm font-medium">
        {comment ? "Owner response" : "Add a comment"}
        <textarea
          name="body"
          required
          maxLength={2000}
          defaultValue={savedResponse ?? ""}
          className="mt-2 block min-h-24 w-full rounded-md border bg-background p-3 text-sm"
          placeholder={
            comment
              ? "Write your response…"
              : "Share a comment about this lesson…"
          }
          disabled={busy}
        />
      </label>
      <p className="text-xs text-muted-foreground">
        {comment
          ? "Plain text. Up to 2,000 characters."
          : "Plain text. Up to 2,000 characters. Comments cannot be edited or deleted."}
      </p>
      {fetcher.data?.error && (
        <p role="alert" className="text-sm text-destructive">
          {fetcher.data.error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : comment ? "Save response" : "Post comment"}
        </Button>
        {comment && (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => setEditing(false)}
          >
            Cancel
          </Button>
        )}
      </div>
      {!comment && fetcher.data?.saved && !busy && (
        <p role="status" className="text-sm text-muted-foreground">
          Comment posted.
        </p>
      )}
    </fetcher.Form>
  );
}

export function LessonComments({
  page,
  isOwner,
  ownerId,
}: {
  page: Page;
  isOwner: boolean;
  ownerId: number;
}) {
  const more = useFetcher<Result>();
  const [older, setOlder] = useState<Page>({
    comments: [],
    hasMore: page.hasMore,
  });
  const newestId = page.comments[0]?.id;
  useEffect(() => {
    setOlder({ comments: [], hasMore: page.hasMore });
  }, [newestId, page.hasMore]);
  useEffect(() => {
    if (more.state === "idle" && more.data?.commentPage) {
      const next = more.data.commentPage;
      setOlder((previous) => ({
        comments: [...previous.comments, ...next.comments].filter(
          (c, i, all) => all.findIndex((other) => other.id === c.id) === i
        ),
        hasMore: next.hasMore,
      }));
    }
  }, [more.state, more.data]);
  const comments = [...page.comments, ...older.comments].filter(
    (c, i, all) => all.findIndex((other) => other.id === c.id) === i
  );
  const hasMore = older.comments.length ? older.hasMore : page.hasMore;

  return (
    <section
      aria-labelledby="lesson-comments-title"
      className="mb-8 space-y-6 border-t pt-6"
    >
      <h2 id="lesson-comments-title" className="text-xl font-semibold">
        Lesson comments
      </h2>
      <CommentForm />
      <p className="text-xs text-muted-foreground">
        Newest first · Visible to enrolled students and the course owner
      </p>
      {comments.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No comments yet. Be the first to comment.
        </p>
      )}
      {comments.map((comment) => (
        <article key={comment.id} className="space-y-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{comment.authorName}</span>
            {comment.userId === ownerId && (
              <span className="text-xs text-muted-foreground">
                Course owner
              </span>
            )}
            <time
              dateTime={comment.createdAt}
              className="text-xs text-muted-foreground"
            >
              {new Date(comment.createdAt)
                .toISOString()
                .replace("T", " ")
                .slice(0, 16)}{" "}
              UTC
            </time>
          </div>
          <p className="whitespace-pre-wrap break-words text-sm">
            {comment.body}
          </p>
          {isOwner ? (
            <CommentForm comment={comment} />
          ) : (
            comment.response && (
              <div className="border-l-2 pl-4">
                <p className="mb-1 text-sm font-medium">
                  Course owner response
                </p>
                <p className="whitespace-pre-wrap break-words text-sm">
                  {comment.response}
                </p>
              </div>
            )
          )}
        </article>
      ))}
      {hasMore && (
        <more.Form method="post">
          <input type="hidden" name="intent" value="load-comments" />
          <input type="hidden" name="before" value={comments.at(-1)?.id} />
          <Button variant="outline" disabled={more.state !== "idle"}>
            {more.state !== "idle" ? "Loading…" : "Load more"}
          </Button>
        </more.Form>
      )}
    </section>
  );
}
