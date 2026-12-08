# Repository Resources

## Knowledge

- [Route map](app/routes.ts): authoritative URL-to-module registration; start feature searches here.
- [Settings route](app/routes/settings.tsx): compact read/write flow with authentication, validation, persistence, and feedback.
- [User service](app/services/userService.ts): synchronous Drizzle user queries and positional update arguments.
- [Schema](app/db/schema.ts) and [database initialization](app/db/index.ts): persistence model and lazy SQLite connection.
- [Test database](app/test/setup.ts) and [course service tests](app/services/courseService.test.ts): isolated in-memory databases built from actual migrations.
- [React Router route modules](https://reactrouter.com/start/framework/route-module): official explanation of loaders, actions, component props, and revalidation. Consulted 2026-11-10; live docs may describe a newer version than package.json.
- [Request logger](request-logger/README.md): separate agent-to-model proxy used to inspect prompts and tool calls.

## Wisdom (Communities)

No community recommendation needed for the initial local code navigation exercise.

## Gaps

Route-level test conventions and purchase/progress invariants need investigation before corresponding lessons.
