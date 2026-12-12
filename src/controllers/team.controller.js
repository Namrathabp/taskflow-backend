const { z } = require('zod');
const prisma = require('../config/db');

const createTeamSchema = z.object({
  name: z.string().min(2, 'Team name must be at least 2 characters'),
  description: z.string().optional(),
});

// POST /api/teams
exports.createTeam = async (req, res, next) => {
  try {
    const { name, description } = createTeamSchema.parse(req.body);

    const team = await prisma.team.create({
      data: {
        name,
        description,
        members: {
          create: { userId: req.user.id, role: 'OWNER' },
        },
      },
      include: {
        members: { include: { user: { select: { id: true, name: true, email: true } } } },
      },
    });

    res.status(201).json(team);
  } catch (err) {
    next(err);
  }
};

// POST /api/teams/join
exports.joinTeam = async (req, res, next) => {
  try {
    const { inviteCode } = z.object({ inviteCode: z.string().min(1) }).parse(req.body);

    const team = await prisma.team.findUnique({ where: { inviteCode } });
    if (!team) {
      return res.status(404).json({ error: 'Invalid invite code' });
    }

    const existingMember = await prisma.teamMember.findUnique({
      where: { userId_teamId: { userId: req.user.id, teamId: team.id } },
    });

    if (existingMember) {
      return res.status(400).json({ error: 'You are already a member of this team' });
    }

    await prisma.teamMember.create({
      data: { userId: req.user.id, teamId: team.id, role: 'MEMBER' },
    });

    res.json({ message: `Joined team "${team.name}" successfully`, team });
  } catch (err) {
    next(err);
  }
};

// GET /api/teams
exports.getMyTeams = async (req, res, next) => {
  try {
    const teams = await prisma.team.findMany({
      where: { members: { some: { userId: req.user.id } } },
      include: {
        _count: { select: { members: true, tasks: true } },
      },
    });
    res.json(teams);
  } catch (err) {
    next(err);
  }
};

// GET /api/teams/:teamId/members
exports.getTeamMembers = async (req, res, next) => {
  try {
    const { teamId } = req.params;

    const membership = await prisma.teamMember.findUnique({
      where: { userId_teamId: { userId: req.user.id, teamId } },
    });
    if (!membership) {
      return res.status(403).json({ error: 'Access denied: Not a team member' });
    }

    const members = await prisma.teamMember.findMany({
      where: { teamId },
      include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    });

    res.json(members);
  } catch (err) {
    next(err);
  }
};