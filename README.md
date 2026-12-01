# Samhällsinformation

[![Frontend CI](https://github.com/Jocke-1994/Samhallsinformation/actions/workflows/frontend-ci.yml/badge.svg)](https://github.com/Jocke-1994/Samhallsinformation/actions/workflows/frontend-ci.yml)
[![Backend CI](https://github.com/Jocke-1994/Samhallsinformation/actions/workflows/ci-backend.yml/badge.svg)](https://github.com/Jocke-1994/Samhallsinformation/actions/workflows/ci-backend.yml)

**Public information from Swedish authorities in one feed, passed on exactly as the source wrote it.**

Samhällsinformation ("public information") collects events from Swedish authorities, county boards, regions and municipalities, such as the Police, SMHI, Trafikverket and MSB, and shows them as a personal news feed. It never interprets, edits or adds opinions to the source material.

**Live:** [samhallsinformation.se](https://samhallsinformation.se)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/si-feed-dark.png">
    <img src="docs/readme/si-feed-light.png" width="820" alt="The Latest news feed with events from Trafikverket and the Police, each tagged Critical, Important or Good to know, with place and time.">
  </picture>
</p>

It started as a school project in the .NET programme at NBI/Handelsakademin, and is run as a real product. The interface is in Swedish.

## Principles

These are never broken:

1. **No opinions.** The system creates no content or opinions of its own.
2. **No interpretation.** Information is passed on, never reworded.
3. **Source requirement.** Nothing is shown without a verified primary source.
4. **Transparency.** It is always clear why a notification was sent, or why it wasn't.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/si-detail-dark.png">
    <img src="docs/readme/si-detail-light.png" width="820" alt="An expanded event: a critical flooding warning from Trafikverket, shown word for word as the source wrote it, with a link to the original.">
  </picture>
</p>

## Features

- **Public feed, FAQ and contact** without logging in.
- **Personal feed.** Signed-in users choose which sources and places to follow.
- **Email notifications** with rules per source, region and severity.
- **Admin area** with statistics, source management, roles, a support inbox and an activity log.
- **Background ingestion.** A hosted service fetches new events from each source and normalises them into one format.

## Tech stack

| Part | Technology |
|:---|:---|
| **Frontend** | React, TypeScript, Vite, Tailwind CSS |
| **Backend** | C#, .NET 10, ASP.NET Core Web API |
| **Database** | Entity Framework Core: SQLite locally, PostgreSQL in production |
| **Ingestion** | `IngestorBackgroundService`, with one ingestor per source |
| **Tests** | xUnit, with Testcontainers running against real PostgreSQL; frontend tests and ESLint |
| **Operations** | Frontend on Vercel, API and database on Railway, email through Resend |
| **CI** | Separate GitHub Actions workflows for frontend and backend. `main` is protected and needs green checks. |

## Roles

| Role | Access |
|:---|:---|
| `User` | The default. News feed and profile settings. |
| `Support` | Handles support tickets and sees system status and the FAQ. |
| `Admin` | Full access to every part of the system. |

## Structure

```
Samhallsinformation/
├── backend/         ASP.NET Core Web API: controllers, application, infrastructure, ingestors, models, data
├── backend.Tests/   xUnit tests for the backend
├── frontend/        React, TypeScript and Vite app
└── docs/            source overview, roadmap and more
```

## Run locally

You need the [.NET 10 SDK](https://dotnet.microsoft.com/download) and [Node.js 22+](https://nodejs.org/).

**Backend**

```bash
cd Samhallsinformation/backend
dotnet restore
dotnet run
```

The API runs on `http://localhost:5000` by default. Without `RESEND_API_KEY`, emails are written to the log instead of being sent.

**Frontend**

```bash
cd Samhallsinformation/frontend
npm install
npm run dev
```

## Tests

```bash
# Backend. The full suite needs Docker for the PostgreSQL/Testcontainers tests.
cd Samhallsinformation
dotnet test

# Backend without Docker
dotnet test --filter "Category!=Postgres"

# Frontend
cd Samhallsinformation/frontend
npm test
npm run lint
```

## API (selection)

| Endpoint | Description |
|:---|:---|
| `GET /api/sources` | All active authorities and sources |
| `GET /api/events` | Events, filtered with `?source`, `?geography`, `?national` and `?page` |
| `GET /api/events/{id}` | One event |

## More documentation (in Swedish)

- [`PROJEKT.md`](PROJEKT.md): project overview, vision and the application's layers
- [`Samhallsinformation/CLAUDE.md`](Samhallsinformation/CLAUDE.md): ways of working and conventions
- [`Samhallsinformation/docs/SESSIONSLOGG.md`](Samhallsinformation/docs/SESSIONSLOGG.md): history of every development session
- [`Samhallsinformation/docs/kallor/`](Samhallsinformation/docs/kallor/): source overview and roadmap towards more authorities and municipalities
- [`TERMINOLOGI.md`](TERMINOLOGI.md): terms used in the project
- [`ER-Diagram.txt`](ER-Diagram.txt): data model
