# System Architecture

The CMS backend follows a distributed and asynchronous architecture designed for high availability and performance.

## Components

1. **API Server (Express / Node.js)**
   Serves as the primary entry point for client requests. Built in TypeScript, it handles request validation, authentication via JWT, and interfaces directly with PostgreSQL and Redis.
   - Author endpoints interact directly with PostgreSQL (Prisma).
   - Public endpoints read primarily through the Redis cache.

2. **Database (PostgreSQL)**
   Stores the core relational data.
   - `users`: Accounts and roles.
   - `posts`: Content records and statuses.
   - `post_revisions`: Snapshot rows for versioning, storing full title and content differences based on updates.

3. **Cache & Message Broker (Redis)**
   Serves a dual purpose:
   - **Data Caching**: Caches responses for published posts (`GET /published`). Cache entries are invalidated upon post updates or publishing actions.
   - **Job Queue Store**: Acts as the backend for BullMQ.

4. **Background Worker (BullMQ / Node.js)**
   A decoupled worker process that subscribes to the `publish-posts` queue.
   - An internal repeating job triggers every minute.
   - Scans the PostgreSQL database for posts where `status` is 'scheduled' and `scheduled_for` is in the past.
   - Updates posts to 'published' using database transactions, ensuring idempotency.

## Interaction Flow
- **Publishing**: When an author requests to publish (`POST /posts/:id/publish`), the API invalidates the corresponding Redis cache key immediately.
- **Scheduling**: When a post is scheduled (`POST /posts/:id/schedule`), it sits in the DB until the Worker finds it. Once found, the Worker transactionally updates the DB and invalidates the cache.
