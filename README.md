# CMS API

A robust content management system backend that supports content lifecycle management, versioning, scheduled publishing via a background worker, and full-text search.

## Features
- **Authentication**: JWT-based auth with `author` and `public` roles.
- **Content Lifecycle**: Draft, schedule, and publish content.
- **Versioning**: Snapshots taken automatically when a post is updated.
- **Scheduled Publishing**: A BullMQ worker runs periodically to publish scheduled posts.
- **Caching**: Published posts are cached with Redis for high performance.
- **Search**: Full-text searching of published posts using PostgreSQL.

## Prerequisites
- Docker and Docker Compose (if running containerized)
- Node.js 20+ (if running locally)

## Getting Started

1. Clone the repository and navigate to the project directory.
2. Ensure Docker is running.
3. Start the entire application stack:
   ```bash
   docker-compose up -d
   ```

### Running Tests
The test suite spans API routes using Jest and Supertest.
```bash
npm run test
```

## API Endpoints

### Authentication
- `POST /auth/register` (creates user, accepts `role` 'author' or 'public')
- `POST /auth/login`

### Author Endpoints (Require JWT & Author role)
- `POST /posts` - Create post
- `GET /posts` - List your posts
- `GET /posts/:id` - Read your post
- `PUT /posts/:id` - Update your post (triggers versioning)
- `DELETE /posts/:id` - Delete your post
- `POST /posts/:id/publish` - Immediate publish
- `POST /posts/:id/schedule` - Schedule publish (body `{ "scheduled_for": "ISO date" }`)
- `GET /posts/:id/revisions` - View revision history
- `POST /media/upload` - Upload image using `multipart/form-data`

### Public Endpoints
- `GET /published` - List published posts
- `GET /published/:id` - Read single published post
- `GET /search?q=...` - Search published posts
