const express = require('express');
const { z } = require('zod');
const prisma = require('../config/db');
const authenticate = require('../middleware/auth');
const upload = require('../middleware/upload');
const taskController = require('../controllers/task.controller');

const router = express.Router();
router.use(authenticate);

const verifyTaskAccess = async (taskId, userId) => {
  return prisma.task.findFirst({
    where: {
      id: taskId,
      team: { members: { some: { userId } } },
    },
  });
};

// POST /api/tasks/ai-draft (Must come before /:taskId routes)
router.post('/ai-draft', taskController.generateTaskDraft);

// POST /api/tasks - Create a new task
router.post('/', async (req, res, next) => {
  try {
    const schema = z.object({
      title: z.string().min(1, 'Title is required'),
      description: z.string().optional(),
      dueDate: z.string().datetime().optional(),
      teamId: z.string().uuid(),
      assigneeId: z.string().uuid().optional(),
    });

    const { title, description, dueDate, teamId, assigneeId } = schema.parse(req.body);

    const isMember = await prisma.teamMember.findUnique({
      where: { userId_teamId: { userId: req.user.id, teamId } },
    });
    if (!isMember) {
      return res.status(403).json({ error: 'You must be a member of this team to create tasks' });
    }

    const task = await prisma.task.create({
      data: {
        title,
        description,
        dueDate: dueDate ? new Date(dueDate) : null,
        teamId,
        creatorId: req.user.id,
        assigneeId: assigneeId || null,
      },
      include: {
        assignee: { select: { id: true, name: true, email: true } },
      },
    });

    const io = req.app.get('io');
    if (io && assigneeId) {
      io.to(`user:${assigneeId}`).emit('task:assigned', {
        message: `New task assigned: "${task.title}"`,
        task,
      });
    }

    res.status(201).json(task);
  } catch (err) {
    next(err);
  }
});

// GET /api/tasks - Filter, sort, search
router.get('/', taskController.getTasks);

// GET /api/tasks/:taskId - Full task details with comments & attachments
router.get('/:taskId', async (req, res, next) => {
  try {
    const task = await prisma.task.findFirst({
      where: {
        id: req.params.taskId,
        team: { members: { some: { userId: req.user.id } } },
      },
      include: {
        creator: { select: { id: true, name: true } },
        assignee: { select: { id: true, name: true, email: true } },
        comments: {
          orderBy: { createdAt: 'asc' },
          include: { author: { select: { id: true, name: true, avatarUrl: true } } },
        },
        attachments: { orderBy: { uploadedAt: 'desc' } },
      },
    });

    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json(task);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/tasks/:taskId - Update status, assignee, or fields
router.patch('/:taskId', taskController.updateTask);

// DELETE /api/tasks/:taskId
router.delete('/:taskId', async (req, res, next) => {
  try {
    const task = await verifyTaskAccess(req.params.taskId, req.user.id);
    if (!task) return res.status(404).json({ error: 'Task not found or access denied' });

    await prisma.task.delete({ where: { id: task.id } });
    res.json({ message: 'Task deleted successfully' });
  } catch (err) {
    next(err);
  }
});

// POST /api/tasks/:taskId/comments - Add comment
router.post('/:taskId/comments', async (req, res, next) => {
  try {
    const { content } = z.object({ content: z.string().min(1) }).parse(req.body);
    const task = await verifyTaskAccess(req.params.taskId, req.user.id);
    if (!task) return res.status(404).json({ error: 'Task not found or access denied' });

    const comment = await prisma.comment.create({
      data: { content, taskId: task.id, authorId: req.user.id },
      include: { author: { select: { id: true, name: true } } },
    });

    const io = req.app.get('io');
    if (io) {
      io.to(`team:${task.teamId}`).emit('task:commented', { taskId: task.id, comment });
    }

    res.status(201).json(comment);
  } catch (err) {
    next(err);
  }
});

// POST /api/tasks/:taskId/attachments - Upload attachment
router.post('/:taskId/attachments', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded. Use form field name "file".' });
    }

    const task = await verifyTaskAccess(req.params.taskId, req.user.id);
    if (!task) return res.status(404).json({ error: 'Task not found or access denied' });

    const fileUrl = `${req.protocol}://${req.get('host')}/uploads/${req.file.filename}`;

    const attachment = await prisma.attachment.create({
      data: {
        fileName: req.file.originalname,
        fileUrl,
        mimeType: req.file.mimetype,
        taskId: task.id,
      },
    });

    res.status(201).json(attachment);
  } catch (err) {
    next(err);
  }
});

module.exports = router;