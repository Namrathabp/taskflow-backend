const { z } = require('zod');
const { GoogleGenAI } = require('@google/genai');
const prisma = require('../config/db');

const updateTaskSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  status: z.enum(['OPEN', 'IN_PROGRESS', 'COMPLETED']).optional(),
  dueDate: z.string().datetime().nullable().optional(),
  assigneeId: z.string().uuid().nullable().optional(),
});

// GET /api/tasks?assignedToMe=true&status=OPEN&search=auth&sortBy=dueDate&order=asc
exports.getTasks = async (req, res, next) => {
  try {
    const {
      assignedToMe,
      status,
      teamId,
      search,
      sortBy = 'createdAt',
      order = 'desc',
    } = req.query;

    const where = {
      team: { members: { some: { userId: req.user.id } } },
      ...(assignedToMe === 'true' && { assigneeId: req.user.id }),
      ...(status && { status }),
      ...(teamId && { teamId }),
      ...(search && {
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    const allowedSortFields = ['dueDate', 'createdAt', 'status', 'title'];
    const sortField = allowedSortFields.includes(sortBy) ? sortBy : 'createdAt';

    const tasks = await prisma.task.findMany({
      where,
      orderBy: { [sortField]: order === 'asc' ? 'asc' : 'desc' },
      include: {
        assignee: { select: { id: true, name: true, email: true } },
        team: { select: { id: true, name: true } },
        _count: { select: { comments: true, attachments: true } },
      },
    });

    res.json({ count: tasks.length, tasks });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/tasks/:taskId
exports.updateTask = async (req, res, next) => {
  try {
    const { taskId } = req.params;
    const data = updateTaskSchema.parse(req.body);

    const existingTask = await prisma.task.findFirst({
      where: {
        id: taskId,
        team: { members: { some: { userId: req.user.id } } },
      },
    });

    if (!existingTask) {
      return res.status(404).json({ error: 'Task not found or access denied' });
    }

    // If reassigning, confirm the new assignee belongs to the same team
    if (data.assigneeId) {
      const assigneeMember = await prisma.teamMember.findUnique({
        where: {
          userId_teamId: { userId: data.assigneeId, teamId: existingTask.teamId },
        },
      });
      if (!assigneeMember) {
        return res.status(400).json({ error: 'Assignee must be a member of the task team' });
      }
    }

    const updatedTask = await prisma.task.update({
      where: { id: taskId },
      data: {
        ...(data.title !== undefined && { title: data.title }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.status !== undefined && { status: data.status }),
        ...(data.dueDate !== undefined && {
          dueDate: data.dueDate ? new Date(data.dueDate) : null,
        }),
        ...(data.assigneeId !== undefined && { assigneeId: data.assigneeId }),
      },
      include: {
        assignee: { select: { id: true, name: true, email: true } },
        team: { select: { id: true, name: true } },
      },
    });

    const io = req.app.get('io');
    if (io) {
      if (data.assigneeId && data.assigneeId !== existingTask.assigneeId) {
        io.to(`user:${data.assigneeId}`).emit('task:assigned', {
          message: `You were assigned to "${updatedTask.title}"`,
          task: updatedTask,
        });
      }
      io.to(`team:${existingTask.teamId}`).emit('task:updated', { task: updatedTask });
    }

    res.json(updatedTask);
  } catch (err) {
    next(err);
  }
};

// POST /api/tasks/ai-draft
exports.generateTaskDraft = async (req, res, next) => {
  try {
    const { title, context } = z
      .object({
        title: z.string().min(2, 'Task title is required'),
        context: z.string().optional(),
      })
      .parse(req.body);

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
    }

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: `Write a clear, concise task description with 3-4 actionable acceptance criteria bullet points for a project task titled: "${title}". Additional context: ${context || 'None'}.`,
    });

    res.json({ generatedDescription: response.text });
  } catch (err) {
    next(err);
  }
};