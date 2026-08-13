# Node School Management System

An interactive, terminal-driven school manager written in **TypeScript on Node
22 with no runtime dependencies at all** — `"dependencies": {}`, standard
library only. TypeScript and c8 are dev-time tools; the program that ships is
plain JavaScript over `node:fs`.

A faithful port of
[rust_school_management_system](https://github.com/sogoyayo/rust_school_management_system),
[python_school_management_system](https://github.com/sogoyayo/python_school_management_system)
and [java_school_management_system](https://github.com/sogoyayo/java_school_management_system),
written the way TypeScript would write it rather than transliterated.

One process hosts many schools. Somebody creates a school and becomes its sole
manager; teachers and students join with that school's code; the manager wires
teachers to courses; students enrol and sit a ten-question quiz; the course's
teacher clears them to graduate.

```bash
npm install && npm run build && npm start
```

## Design

Four layers, dependencies pointing one way only:

| Layer | Responsibility | Boundary |
|---|---|---|
| `cli` | Prompts, menus, rendering — the only code that knows a terminal exists | takes `Services` |
| `services` | Use cases and every business rule | eight interfaces, one impl each |
| `store` | In-memory state, multi-tenant | `SchoolStore` interface, `Registry` implements |
| `domain` | Types, unions, scoring — no I/O, no state | — |

Every layer names the layer below it by **interface**. Nothing above
`services` can name a `Default*` class — they are not exported — and nothing
above `SchoolStore` mentions `Registry`, so swapping either is a change in
`makeServices` and nowhere else.

Because the rules never touch stdin, each one is provable by a three-line unit
test rather than by driving a menu. Every service re-checks its preconditions
even where the menus already make the bad path unreachable.

### Rules the system enforces

- One manager per school, fixed at creation
- A course has at most one teacher; a teacher may hold any number of courses
- A student holds one or two courses, never three
- Only the assigned teacher may rescale a course or clear a student
- Graduation is refused below the course's pass mark, with both numbers named
- Retakes are unlimited and the latest attempt is the live result
- A failed retake revokes a graduation already held
- Dropping a course erases its score and graduation mark
- A grading scale must cover 0–100 with no gaps or overlaps
- No ID from one school can be used at another

### Notable choices

**Branded strings for identifiers.** TypeScript has no nominal types, so an ID
is a `string` tagged with a compile-time-only marker:

```ts
declare const brand: unique symbol;
type Brand<T, B extends string> = T & { readonly [brand]: B };
export type TeacherId = Brand<string, 'TeacherId'>;
```

Passing a `StudentId` where a `TeacherId` belongs is a compile error, and the
runtime value is exactly the rendered form. That last part is the whole reason
for the design: these are `Map` keys on nearly every lookup, and a `Map` keyed
by an *object* compares by reference — two structurally identical IDs would be
two different keys. Branded primitives compare by value, for free.

**Discriminated unions instead of enums.** `QuestionKind` is a union of three
object shapes, so a `switch` over `kind.type` narrows each arm to exactly the
data that arm carries. Each switch ends in `default: return unreachable(kind)`,
where `unreachable(value: never)` makes a missing case a *compile* error — and
throws at runtime if one ever slips through anyway.

**Grades are derived, never stored.** An attempt keeps only its raw score; the
letter is computed through the course's *current* scale. Editing a scale
re-grades the whole course instantly, and a stale grade is not representable.

**Synchronous input, deliberately.** Node has no synchronous `readline`, and
making the whole program `async` to prompt for a name would be a large change
in service of nothing. `StdinLines` reads file descriptor 0 with
`fs.readSync` and buffers, behind a two-method `Lines` interface. The tests
drive that interface with canned strings — and drive the *real* one in a child
process with piped stdin, so the reader that ships is the one under test.

**Strict everywhere.** `strict`, plus `noUncheckedIndexedAccess`,
`exactOptionalPropertyTypes`, `noImplicitOverride`, `noUnusedLocals` and
`verbatimModuleSyntax`. `noUncheckedIndexedAccess` in particular means every
array index is `T | undefined` until proven otherwise, which is what stops a
menu choice from indexing past the end of a list.

## How it differs from the other ports

| | Rust | Python | Java | TypeScript |
|---|---|---|---|---|
| Errors | `Result<T, AppError>` | raised exceptions | unchecked `AppException` | thrown `AppError` subclasses |
| Sum types | `enum` with payloads | union + `match` | sealed interface + `switch` | discriminated union + `never` |
| Identity | newtype structs | `NewType` | records | branded strings |
| Immutability | ownership, `&`/`&mut` | frozen dataclasses | records, `List.copyOf` | `readonly`, `#private` fields |
| Column padding | `Formatter::pad` | `__format__` | `String.format` | `String.padEnd` |
| Internal visibility | `pub(crate)` | `_private` convention | package-private impls | unexported classes |
| Abstraction seams | modules | duck typing | interfaces | interfaces |

Two rows worth expanding.

**Identity.** Rust and Java can wrap a value in a type and get value equality
for free. TypeScript cannot: a wrapper object would break every `Map` lookup in
the program. Branding gives the compile-time distinction without changing what
the value *is* at runtime — the trade being that a cast can forge one, which is
why every ID is built by a constructor function that validates first.

**Sum types.** Rust's `match` is exhaustive by the compiler's own rules. The
`unreachable(value: never)` helper reproduces that: if a new `QuestionKind`
variant is added and a `switch` is not updated, the narrowed type in the
`default` arm is no longer `never` and the call fails to compile.

Behaviour is otherwise identical. Running the same scripted walkthrough through
all four programs produces **byte-identical output**, save for the banner and
the randomly generated school code.

## Testing

```bash
npm test       # 387 tests
npm run coverage   # the same tests, plus the c8 gate at 90%
```

**387 tests, 99.8% line coverage and 100% function coverage**, with
`cli/portals`, `app.ts` and `main.ts` excluded (menu wiring, covered by the
manual walkthrough instead) along with `services/types.ts`, which is
declarations only and emits no runtime code. `domain` and `services` are both
at 100%.

Every rule has a passing *and* a failing test — a test proving assignment works
is worth little without its twin proving a second teacher is refused. Beyond
that:

- `isolation.test.ts` is table-driven over every entry point that takes a
  person's ID, and asserts twice per row: that a foreign ID is refused, and
  that the refusal changed nothing at either school. Adding a service without
  adding its row fails the count assertion.
- `seam.test.ts` builds the entire service layer over a hand-written
  `SchoolStore` that records what it was asked, proving the interface is
  substitutable rather than decorative.
- `cli.test.ts` drives the prompt loop through its `Lines`/`Output` seam: EOF
  raises `InputClosed` instead of spinning, a broken validator hits a bounded
  retry ceiling instead of hanging, and menu bounds are checked at `0`, `max`
  and `max + 1`.
