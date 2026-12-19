import { RuleTester } from "oxlint/plugins-dev";

import { noUnexplainedSwallowedErrorRule } from "./no-unexplained-swallowed-error.ts";

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } });
const handler = { messageId: "droppedHandler" };
const emptyCatch = { messageId: "emptyCatch" };
const effect = { messageId: "ignoredEffect" };

tester.run("anti-slop/no-unexplained-swallowed-error", noUnexplainedSwallowedErrorRule, {
  valid: [
    // Promise .catch
    "// The socket may already be closed.\nawait socket.close().catch(() => undefined)",
    "await socket.close().catch((error) => report(error))",
    "await socket.close().catch(function (error) { report(error) })",
    "await socket.close().catch(function retry(error) { return retry(error) })",
    "await socket.close().catch(report)",
    "const schema = z.string().catch(undefined)",
    "const schema = z.string().catch('fallback')",
    "await socket\n  .close()\n  // The socket may already be closed.\n  .catch(() => undefined)",
    // catch clause
    "try { run() } catch (error) { report(error) }",
    "try { run() } catch ({ message }) { report(message) }",
    "try { run() } catch {\n  // The file may not exist yet.\n}",
    "try { run() } catch {\n  // The file may not exist yet.\n  fallback()\n}",
    "try {\n  run()\n  // The file may not exist yet.\n} catch {\n  fallback()\n}",
    // Effect.ignore and Effect.orDie
    "// The peer may already be gone.\nconst closed = close.pipe(Effect.ignore)",
    "close.pipe(\n  // The peer may already be gone.\n  Effect.ignore,\n)",
    "// The peer may already be gone.\nconst closed = Effect.ignore(close)",
    "// Startup failure is a defect: nothing can run without the store.\nconst started = start.pipe(Effect.orDie)",
    "const ignore = Effect.ignoreLogged\nconst other = Layer.orDie",
    "const closed = other.pipe(ignore)",
    // Effect.catch*
    "close.pipe(Effect.catch((error) => report(error)))",
    "close.pipe(Effect.catchAll(function (error) { return report(error) }))",
    "close.pipe(Effect.catchCause((cause) => Effect.logError(cause)))",
    "close.pipe(Effect.catchTag('Closed', (closed) => report(closed)))",
    "Effect.catch(close, (error) => report(error))",
    "close.pipe(Effect.catch(handleError))",
    "close.pipe(\n  // The peer may already be gone.\n  Effect.catchCause(() => Effect.void),\n)",
    "// The tail must not reject.\nawait tail.then(() => next(), () => undefined)",
    "await tail.then(() => next(), (error) => report(error))",
    "await tail.then(() => next())",
    // Effect.catchDefect and Effect.catchTags
    "close.pipe(Effect.catchDefect((defect) => report(defect)))",
    "close.pipe(\n  // The peer may already be gone.\n  Effect.catchDefect(() => Effect.void),\n)",
    "close.pipe(Effect.catchTags({ Closed: (closed) => report(closed) }))",
    "close.pipe(Effect.catchTags({ Closed: handleClosed }))",
    "close.pipe(\n  Effect.catchTags({\n    // The artifact may already be gone.\n    Closed: () => Effect.succeed(null),\n  }),\n)",
    // Only a comment that starts its line is a reason
    "value += 1\n// The socket may already be closed.\nawait socket.close().catch(() => undefined)",
  ],
  invalid: [
    // Promise .catch
    { code: "await socket.close().catch(() => undefined)", errors: [handler] },
    { code: "await socket.close().catch(async () => {})", errors: [handler] },
    { code: "await socket.close().catch(function () {})", errors: [handler] },
    { code: "await socket.close().catch((error) => undefined)", errors: [handler] },
    { code: "await socket.close().catch(({ message }) => undefined)", errors: [handler] },
    // A function's own name is not its error
    {
      code: "await socket.close().catch(function retry(error) { return retry() })",
      errors: [handler],
    },
    {
      code: "// The socket may already be closed.\n\nawait socket.close().catch(() => undefined)",
      errors: [handler],
    },
    {
      code: "// The socket may already be closed.\nconst before = 1\nawait socket.close().catch(() => undefined)",
      errors: [handler],
    },
    { code: "//\nawait socket.close().catch(() => undefined)", errors: [handler] },
    {
      code: "// The socket may already be closed.\nawait socket\n  .close()\n  .catch(() => undefined)",
      errors: [handler],
    },
    {
      code: "// The first close may fail.\nawait first\n  .catch(() => undefined)\n  .then(() => second)\n  .catch(() => undefined)",
      errors: [handler, handler],
    },
    // catch clause
    { code: "try { run() } catch {}", errors: [emptyCatch] },
    { code: "try { run() } catch { fallback() }", errors: [emptyCatch] },
    { code: "try { run() } catch (error) { fallback() }", errors: [emptyCatch] },
    { code: "try { run() } catch ({ message }) { fallback() }", errors: [emptyCatch] },
    {
      code: "try { run() } catch {\n  fallback()\n  // The file may not exist yet.\n}",
      errors: [emptyCatch],
    },
    {
      code: "try { run() } catch {\n  //\n  fallback()\n}",
      errors: [emptyCatch],
    },
    // Effect.ignore and Effect.orDie
    { code: "const closed = close.pipe(Effect.ignore)", errors: [effect] },
    { code: "const closed = Effect.ignore(close)", errors: [effect] },
    { code: "const started = start.pipe(Effect.orDie)", errors: [effect] },
    {
      code: "// The peer may already be gone.\n\nconst closed = close.pipe(Effect.ignore)",
      errors: [effect],
    },
    {
      code: "close.pipe(\n  Effect.ignore,\n  // The peer may already be gone.\n)",
      errors: [effect],
    },
    // Effect.catch*
    { code: "close.pipe(Effect.catch(() => Effect.void))", errors: [handler] },
    { code: "close.pipe(Effect.catchAll(() => Effect.void))", errors: [handler] },
    { code: "close.pipe(Effect.catchCause(() => Effect.void))", errors: [handler] },
    { code: "close.pipe(Effect.catchTag('Closed', () => Effect.void))", errors: [handler] },
    { code: "close.pipe(Effect.catch((error) => Effect.void))", errors: [handler] },
    { code: "Effect.catch(close, () => Effect.void)", errors: [handler] },
    { code: "close.pipe(Effect.catch(function onError(e) { return onError }))", errors: [handler] },
    {
      code: "// The peer may already be gone.\n\nclose.pipe(Effect.catchCause(() => Effect.void))",
      errors: [handler],
    },
    // .then(onFulfilled, onRejected)
    { code: "await tail.then(() => next(), () => undefined)", errors: [handler] },
    // Effect.catchDefect and Effect.catchTags
    { code: "close.pipe(Effect.catchDefect(() => Effect.void))", errors: [handler] },
    {
      code: "close.pipe(Effect.catchTags({ Closed: () => Effect.succeed(null) }))",
      errors: [handler],
    },
    {
      code: "// The artifact may already be gone.\nclose.pipe(Effect.catchTags({\n  Closed: () => Effect.succeed(null),\n}))",
      errors: [handler],
    },
    // An end-of-line comment is not a reason for the code below it
    {
      code: "value += 1 // bump\nawait socket.close().catch(() => undefined)",
      errors: [handler],
    },
    {
      code: "try {\n  run() // set the value\n} catch {\n  fallback()\n}",
      errors: [emptyCatch],
    },
  ],
});
