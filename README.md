# TaskFlow Backend API

A collaborative task tracking and project management REST API built with **Node.js**, **Express**, **PostgreSQL**, **Prisma ORM**, and **Socket.io**.

## Features

- **Authentication & Security:** JWT-based authentication, `bcryptjs` password hashing, and database-backed token revocation on logout.
- **Team Collaboration:** Create teams/projects, invite members via unique invite codes, and manage role-based team membership.
- **Task Management:** Full CRUD operations with status tracking (`OPEN`, `IN_PROGRESS`, `COMPLETED`), due dates, assignee management, keyword search, filtering, and sorting.
- **Comments & File Attachments:** Threaded task comments and multipart file uploads (`multer`) for images, PDFs, and documents.
- **Real-Time Notifications:** Instant WebSocket events via `socket.io` when tasks are assigned or commented on.
- **AI Task Assistant:** Optional endpoint powered by Google Gemini (`@google/genai`) to generate structured task descriptions and acceptance criteria from a title.

---

## Tech Stack

- **Runtime:** Node.js (v18+)
- **Framework:** Express.js
- **Database:** PostgreSQL + Prisma ORM
- **Validation:** Zod
- **Real-Time:** Socket.io
- **File Uploads:** Multer

---

## Getting Started

### 1. Prerequisites
- Node.js v18 or higher
- PostgreSQL running locally or via container

### 2. Installation
```bash
git clone <your-repo-url>
cd taskflow-backend
npm install