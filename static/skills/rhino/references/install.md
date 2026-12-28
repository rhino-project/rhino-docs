# Install: from nothing to a running app

The user should not need to know any of these commands. You ask, you run, you verify, you explain in one line what happened.

Contents: [Ask](#1-ask) · [Check the machine](#2-check-the-machine) · [Layout](#3-layout) · [Laravel](#laravel) · [Rails](#rails) · [NestJS](#nestjs) · [Client](#client) · [Prove it](#prove-it-works) · [Finish](#finish)

## 1. Ask

Ask in one round, with a recommendation for each. Skip what the user already told you.

1. **Are you technical?** Decides how you ask everything else.
2. **What are you building, in a few sentences?** Or a document, repository or design to read.
3. **Server stack**: Laravel, Rails or NestJS. If they have no preference, recommend Laravel (most complete docs and best-practice guide) or whichever language they or their team already know. Do not ask a non-technical user: choose and tell them.
4. **Apps**: web, mobile, both, or API only. This usually reveals the route groups.
5. **Will separate companies or teams use it, each seeing only its own data?** That is multi-tenancy. It is expensive to add later, so if the answer is "maybe", choose yes.
6. **Database**: PostgreSQL or MySQL for anything real. SQLite is fine to try things out. Use the same engine in tests as in production.
7. **Git**: one repository (recommended) or separate ones, and may you commit as you go?

Fill in the rest with defaults and say so: test framework (Pest or PHPUnit, RSpec, the Nest default), organizations identified by `slug`, audit trail on.

## 2. Check the machine

Check versions before creating anything:

| Stack | Needs |
|---|---|
| Laravel | PHP 8.2+ (current Laravel may need newer), Composer |
| Rails | Ruby 3.3+, Rails 8+ |
| NestJS | Node 20+ |
| Any client | Node 20+ |

If something is missing, say what, propose the usual installer for their system (Homebrew, Laravel Herd or php.new, rbenv or mise, nvm, winget), and ask before running it, since it changes their machine. Never use `sudo` without asking. Check that the ports and database you want are free.

## 3. Layout

One repository, unless the user prefers otherwise:

```
my-app/
├── .rhino/        the plan (this skill)
├── server/        the API
├── web/           React client
└── mobile/        Expo client, if any
```

Never create a project over an existing non-empty folder. With separate repositories, keep `.rhino/` in the server's folder and say so in the `CLAUDE.md` or `AGENTS.md` of the others.

The generators put their own `.rhino/blueprints/` inside `server/`. That is a different thing. Both can coexist.

**Check the installed version before the fixes below.** Steps marked **up to** a version repair what the installer of that version left broken, and later versions already do them. Find it with `composer show rhino-project/rhino-laravel`, `bundle info rhino-rails` or `npm ls @rhino-dev/rhino-nestjs`. Upgrading the package does not repair files an older installer already wrote, so an existing app still needs those steps.

---

## Laravel

```bash
composer create-project laravel/laravel server
cd server
composer require rhino-project/rhino-laravel:^4.0 laravel/sanctum
```

Set the database in `.env` before the next step.

`php artisan rhino:install` is an interactive wizard. Plain `--no-interaction` skips multi-tenancy. To answer it from a script, run it with `APP_ENV=testing`, which makes the prompts read plain lines from standard input. Order: features, test framework, organization column, roles, migrate, seed, configure bootstrap, AI skill (`no`: it is already installed), other AI tools (`no`).

```bash
printf '%s\n' "publish,multi_tenant,audit_trail" "phpunit" "slug" "admin, agent, viewer" \
  "yes" "yes" "yes" "no" "no" | APP_ENV=testing php artisan rhino:install
```

If there is a `.env.testing`, the migrations go to that database, so run `php artisan migrate --seed` afterwards. If the prompts changed, ask the user to run it in their terminal and tell them what to choose.

Single-tenant app: features, test framework, migrate, configure bootstrap, AI skill: `"publish,audit_trail" "phpunit" "yes" "yes" "no"`. Up to 4.10.0 the "configure bootstrap" question does not exist: `"publish,audit_trail" "phpunit" "yes" "no" "no"`.

**Every version:**

1. **CORS.** Pagination is in response headers, and a browser on another origin cannot read them unless they are exposed. Run `php artisan config:publish cors` and set `'exposed_headers' => ['X-Current-Page','X-Last-Page','X-Per-Page','X-Total']`.
2. **Demo users.** The seeders create `user1@organization1.com`-style admins with the password `password`. Replace them with one demo user per role, and never let them run in production.
3. **Single tenant permissions** live in `users.permissions`, a JSON list. Assign it in a seeder. Never add it to `$fillable`.

**Up to 4.10.1, multi-tenant:** the wizard creates no table for invitations, so they answer 500. Upgrade, then add it. In an app installed by a later version it is already there:

```bash
cp vendor/rhino-project/rhino-laravel/database/migrations/*_create_organization_invitations_table.php \
  "database/migrations/$(date -u +%Y_%m_%d_%H%M%S)_create_organization_invitations_table.php"
php artisan migrate
```

**Up to 4.10.0, multi-tenant:**

1. **Role and organization policies are wide open. Fix this first.** The generated `RolePolicy` lets any signed-in user create, edit and delete roles, and `OrganizationPolicy` lets any member edit or delete the organization. `roles` is shared by every tenant, so it must be read-only. `$exceptActions` on the model is not enough, because `/nested` writes through the policy:
   ```php
   class RolePolicy extends \Rhino\Policies\ResourcePolicy
   {
       protected ?string $resourceSlug = 'roles';

       public function create(?Authenticatable $user): bool { return false; }
       public function update(?Authenticatable $user, $role): bool { return false; }
       public function delete(?Authenticatable $user, $role): bool { return false; }
       public function restore(?Authenticatable $user, $role): bool { return false; }
       public function forceDelete(?Authenticatable $user, $role): bool { return false; }
   }
   ```
   `OrganizationPolicy` also extends `ResourcePolicy`, with `$resourceSlug = 'organizations'`. For `view`, `update`, `delete`, `restore` and `forceDelete`, return `parent::...` **and** `$user->organizations()->whereKey($organization->getKey())->exists()`. Roles that list these now need `roles.index` or `organizations.index`.
2. **Routes.** The wizard writes an older `routes/api.php` without `/{model}/computed` and per-group auth. Publish the current one, before adding any custom route:
   ```bash
   php artisan vendor:publish --provider='Rhino\GlobalControllerServiceProvider' --tag=routes --force
   grep -c computed routes/api.php    # must not be 0
   ```
3. **Validation errors.** The generated `bootstrap/app.php` turns a thrown `ValidationException` into only `{"message": "Validation failed"}`. Add `'errors' => $e->errors()`, or the reasons given by observers and custom controllers are lost.

**Up to 4.10.0, single-tenant**, the wizard leaves this undone:

- `api: __DIR__.'/../routes/api.php'` in `withRouting()` of `bootstrap/app.php`
- `php artisan vendor:publish --tag=sanctum-migrations`, or login has no table for tokens
- `HasApiTokens` and `Rhino\Traits\HasPermissions` on `User`
- a nullable JSON `permissions` column on `users`, cast to `array` and **not** fillable

## Rails

```bash
rails new server --api --database=postgresql
cd server
bundle add rhino-rails -v "~> 4.0"
```

`bin/rails rhino:install` needs a real terminal (arrow keys and space). Drive it with `expect` or `tmux`, or ask the user to run it and tell them what to choose. Answer yes to migrating and seeding, unless the version is 4.10.0 or earlier.

**Every version:**

1. **CORS.** Enable `rack-cors` and expose the four pagination headers.
2. **Email sender.** Set `config.action_mailer.default_options = { from: "..." }`, or mail servers refuse the invitation email.
3. **Demo users.** Replace the seeded admins with one user per role, each with its `UserRole` and `OrgRolePermission` rows, and never let them run in production.
4. **Single tenant.** The wizard creates no `User` model or table. Add one with `has_secure_password`, a unique `api_token` (`has_secure_token :api_token`) and a JSON `permissions` column.

**Up to 4.10.1**, invitations do not work: there is no table, everyone is refused, and the email has no template. Upgrade, which fixes the last two, then add the table. In an app installed by a later version it is already there:

```bash
cp "$(bundle show rhino-rails)/lib/rhino/templates/multi_tenant/migrations/create_organization_invitations.rb.erb" \
  "db/migrate/$(date -u +%Y%m%d%H%M%S)_create_organization_invitations.rb"
bin/rails db:migrate
```

If you had made your own table, keep it, but check that no unique index covers the email, or a second invitation to the same person fails.

**Up to 4.10.0**, answer **no** to migrating and seeding, then fix these first (found on Rails 8.1):

1. **Request context. This one is a data leak.** Add `require "request_store"` right after `Bundler.require(*Rails.groups)` in `config/application.rb`. Without it the current organization is always empty: every permission check fails, and in your own controllers the organization scope returns the rows of **every** organization.
2. **Migration names.** The multi-tenant migrations get a 16-digit timestamp that Rails refuses (`InvalidMigrationTimestampError`), while the wizard still prints a tick. Rename them to 14 digits, keeping their order:
   ```bash
   cd db/migrate
   for f in [0-9]*; do n=${f%%_*}; [ ${#n} -eq 16 ] && mv "$f" "${n:0:12}${n:14:2}_${f#*_}"; done
   cd ../..
   ```
3. **API tokens.** `users` has no token column, so login returns a token that is then rejected. Run `bin/rails g migration AddApiTokenToUsers api_token:string:uniq` and add `has_secure_token :api_token` to `User`. Add `reset_password_token` and `reset_password_sent_at` too, or password recovery answers 500.
4. **Route group.** `config/initializers/rhino.rb` leaves every group commented out, and ignores the column you chose. Set:
   ```ruby
   config.route_group :tenant, prefix: ":organization",
     middleware: [Rhino::Middleware::ResolveOrganizationFromRoute], models: :all
   config.multi_tenant = { organization_identifier_column: "slug" }
   ```
   Single tenant: `config.route_group :default, prefix: "", middleware: [], models: :all`.
5. **Roles** are shared by every tenant, and an admin with `*` can edit them. In `RolePolicy`, make `create?`, `update?`, `destroy?`, `restore?` and `force_delete?` return `false`.
6. **Seeds.** `db/seeds.rb` does not load `db/seeds/*.rb`. Load the role seeder, then the organization seeder.

Then `bin/rails db:prepare` and read the output.

## NestJS

Rhino supports NestJS 10 and 11, Prisma 5 and 6, and Zod 3. The newest versions of all three install by default and fail with `ERESOLVE`, so pin them. Do not use `--force`. A warning about `@nestjs/passport` is harmless.

```bash
npx @nestjs/cli@11 new server --package-manager npm --skip-git
cd server
npm install @rhino-dev/rhino-nestjs@^4.0 @prisma/client@6 zod@3 dotenv
npm install -D prisma@6
npx rhino install
```

The wizard only writes a config stub and, if asked, an `AuditLog` model. Wire the rest:

1. `prisma/schema.prisma`: User, Organization, Role, UserRole, OrgRolePermission and your models, following https://rhino-project.org/nestjs/getting-started. `DATABASE_URL` and a long random `JWT_SECRET` in `.env`. Then `npx prisma migrate dev --name init` and a seed.
2. `src/rhino.config.ts`: `buildRhinoConfig(prisma)` with models, route groups, `multiTenant` and `auth`. Delete the unused `src/rhino.setup.ts`. Include the group that lets people sign in, or `/api/auth/login` answers 401:

```ts
routeGroups: {
  auth: { prefix: 'auth', models: [], skipAuth: true },
  tenant: { prefix: ':organization', models: ['tickets'] },
},
```

3. `src/app.module.ts`:

```ts
const prisma = new PrismaClient();

@Module({
  imports: [
    RhinoModule.forRoot(buildRhinoConfig(prisma), {
      registerControllers: true,
      autoPolicyGuard: true,
      autoRouteGroupMiddleware: true,
      autoAuthGuard: false,         // JwtAuthGuard below
      autoTenantMiddleware: false,  // createTenantRouteRewrite in main.ts
    }),
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
  ],
})
export class AppModule {}
```

4. `src/main.ts`. Without `createTenantRouteRewrite`, addresses such as `/api/acme/tickets/1` answer 404 or 401. Without the user middleware before it, the membership check is skipped:

```ts
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import {
  AuthService, RHINO_CONFIG, RHINO_PRISMA_CLIENT, applyRhinoRouting, createTenantRouteRewrite,
} from '@rhino-dev/rhino-nestjs';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({
    origin: [process.env.CLIENT_URL ?? 'http://localhost:5173'],
    exposedHeaders: ['X-Current-Page', 'X-Last-Page', 'X-Per-Page', 'X-Total'],
  });

  // The tenant check runs before Nest's guards, so it needs the user early.
  const auth = app.get(AuthService);
  app.use((req: any, _res: any, next: any) => {
    const [scheme, token] = String(req.headers.authorization ?? '').split(' ');
    if (scheme === 'Bearer' && token) {
      try {
        req.user = { id: auth.verifyToken(token).sub };
      } catch {
        // JwtAuthGuard answers 401 for an invalid token.
      }
    }
    next();
  });
  app.use(createTenantRouteRewrite({ prisma: app.get(RHINO_PRISMA_CLIENT), config: app.get(RHINO_CONFIG) }));

  applyRhinoRouting(app, { prefix: 'api' });
  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
```

5. If `roles` is a registered model, give it a policy whose `create()`, `update()` and `delete()` return `false`. Roles are shared by every organization.
6. Invitations need an `OrganizationInvitation` model, and `routeGroup String?` on it and on `UserRole`. Copy it from https://rhino-project.org/nestjs/invitations. **Up to 4.10.1, upgrade before using them**: any organization's admin can take over an invitation of another organization, and registering with a made-up token creates an account.
7. **Up to 4.10.0, do not register the `organization` model with write permissions.** Inside one organization, `/api/acme/organizations/2` reads and changes any other. Leave it out, or make its policy deny everything but what a custom, checked endpoint does. Later versions limit it to the current organization.

## Client

Web:

```bash
npm create vite@latest web -- --template react-ts
cd web
npm install @rhino-dev/rhino-react@^4.0 @tanstack/react-query axios react-router-dom
```

Mobile: `npx create-expo-app@latest mobile`, then the same Rhino packages. See https://rhino-project.org/react-native/getting-started.

Set up `configureApi`, one `QueryClient` and `AuthProvider` as shown in [client.md](client.md). Set `RHINO_CLIENT_PATH` (and `RHINO_MOBILE_PATH`) in the server's `.env` so types can be exported into the client.

## Prove it works

A finished command is not a working install. Start the server and check, with real requests:

| Check | Expect |
|---|---|
| Log in as a demo user | a token |
| List a resource with the token | 200 with `data` |
| The same without a token | 401 |
| An organization the user does not belong to | 404 |
| Another organization's record, by its id | 404 |
| The least privileged role tries to create a role, or edit the organization | 403, or 405/404 if the action is off |
| The client signs in and shows data in the browser | screenshot |

If any check fails, fix it now. Everything later is built on this.

## Finish

1. Install this skill in the project so teammates and other machines get it: copy it to `.claude/skills/rhino/` (Claude Code) or `.agents/skills/rhino/` (Codex and others).
2. Laravel creates its own `CLAUDE.md` and `AGENTS.md`, with setup steps for a new project. Replace them. In the project's `CLAUDE.md` or `AGENTS.md`, write: "This app uses Rhino. Use the `rhino` skill for any change. The plan and current state are in `.rhino/`, which is not in git."
3. Check `.gitignore` covers `.env`, dependencies, build output and the plan (see "Out of git" in [planning.md](planning.md)). If the user agreed, make the first commit.
4. Write the first checkpoint, then go to [discovery.md](discovery.md).
