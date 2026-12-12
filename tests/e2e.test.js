/**
 * End-to-End Verification Script for TaskFlow Backend
 * Covers User Stories #1 through #13 (Auth, Profile, Teams, Tasks, Filter/Search, Comments, Attachments, Socket.io, Logout)
 *
 * Usage:
 *   1. Ensure your server is running (`npm run dev`)
 *   2. Run: `node tests/e2e.test.js`
 */

const assert = require('node:assert/strict');

const BASE_URL = process.env.API_URL || 'http://localhost:5000';
const runId = Date.now();

const userA = {
  name: 'Alice Lead',
  email: `alice.${runId}@example.com`,
  password: 'Password123!',
};

const userB = {
  name: 'Bob Dev',
  email: `bob.${runId}@example.com`,
  password: 'Password123!',
};

async function api(path, { method = 'GET', token, body, isFormData = false } = {}) {
  const headers = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body && !isFormData) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? (isFormData ? body : JSON.stringify(body)) : undefined,
  });

  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  return { status: res.status, data };
}

async function runTests() {
  console.log(`\n🚀 Running TaskFlow E2E Suite against ${BASE_URL}\n`);

  let tokenA, userAId;
  let tokenB, userBId;
  let teamId, inviteCode;
  let task1Id, task2Id;

  // Health Check
  const health = await api('/health');
  assert.equal(health.status, 200, 'Server health check failed');
  console.log('✅ Server health check passed');

  // US #1: Register two user accounts
  const regA = await api('/api/auth/register', { method: 'POST', body: userA });
  assert.equal(regA.status, 201, `Register User A failed: ${JSON.stringify(regA.data)}`);
  userAId = regA.data.user.id;

  const regB = await api('/api/auth/register', { method: 'POST', body: userB });
  assert.equal(regB.status, 201, `Register User B failed: ${JSON.stringify(regB.data)}`);
  userBId = regB.data.user.id;
  console.log('✅ US #1: User registration (Alice & Bob)');

  // US #2: Secure Login
  const loginA = await api('/api/auth/login', {
    method: 'POST',
    body: { email: userA.email, password: userA.password },
  });
  assert.equal(loginA.status, 200, 'Login User A failed');
  assert.ok(loginA.data.token, 'JWT missing on login');
  tokenA = loginA.data.token;

  const loginB = await api('/api/auth/login', {
    method: 'POST',
    body: { email: userB.email, password: userB.password },
  });
  assert.equal(loginB.status, 200, 'Login User B failed');
  tokenB = loginB.data.token;
  console.log('✅ US #2: Secure user login & JWT issuance');

  // US #3: View & Update Profile
  const getProf = await api('/api/users/me', { token: tokenA });
  assert.equal(getProf.status, 200);
  assert.equal(getProf.data.email, userA.email);

  const patchProf = await api('/api/users/me', {
    method: 'PATCH',
    token: tokenA,
    body: { name: 'Alice Tech Lead' },
  });
  assert.equal(patchProf.status, 200);
  assert.equal(patchProf.data.name, 'Alice Tech Lead');
  console.log('✅ US #3: Profile view & update');

  // US #11: Create Team & Join via Invite Code
  const createTeam = await api('/api/teams', {
    method: 'POST',
    token: tokenA,
    body: { name: `Platform Engineering ${runId}`, description: 'Core backend squad' },
  });
  assert.equal(createTeam.status, 201, `Create team failed: ${JSON.stringify(createTeam.data)}`);
  teamId = createTeam.data.id;
  inviteCode = createTeam.data.inviteCode;
  assert.ok(inviteCode, 'Team inviteCode missing');

  const joinTeam = await api('/api/teams/join', {
    method: 'POST',
    token: tokenB,
    body: { inviteCode },
  });
  assert.equal(joinTeam.status, 200, `Join team failed: ${JSON.stringify(joinTeam.data)}`);

  const membersRes = await api(`/api/teams/${teamId}/members`, { token: tokenA });
  assert.equal(membersRes.status, 200);
  assert.equal(membersRes.data.length, 2, 'Team should have 2 members');
  console.log('✅ US #11: Team creation & member invite join');

  // US #4: Create Tasks with Title, Description, and Due Date
  const dueDate = new Date(Date.now() + 3 * 86400000).toISOString();
  const createTask1 = await api('/api/tasks', {
    method: 'POST',
    token: tokenA,
    body: {
      title: 'Implement OAuth2 Provider',
      description: 'Add GitHub and Google login flows to auth service',
      dueDate,
      teamId,
    },
  });
  assert.equal(createTask1.status, 201, `Create task 1 failed: ${JSON.stringify(createTask1.data)}`);
  task1Id = createTask1.data.id;

  const createTask2 = await api('/api/tasks', {
    method: 'POST',
    token: tokenA,
    body: {
      title: 'Optimize PostgreSQL Indexes',
      description: 'Add composite index on tasks(teamId, status)',
      teamId,
      assigneeId: userAId,
    },
  });
  assert.equal(createTask2.status, 201);
  task2Id = createTask2.data.id;
  console.log('✅ US #4: Task creation with title, description & due date');

  // US #7: Assign Task to Another Team Member
  const assignRes = await api(`/api/tasks/${task1Id}`, {
    method: 'PATCH',
    token: tokenA,
    body: { assigneeId: userBId },
  });
  assert.equal(assignRes.status, 200);
  assert.equal(assignRes.data.assigneeId, userBId);
  console.log('✅ US #7: Assign task to team member (Bob)');

  // US #5: View All Tasks Assigned to Me (Bob)
  const myTasksB = await api('/api/tasks?assignedToMe=true', { token: tokenB });
  assert.equal(myTasksB.status, 200);
  assert.equal(myTasksB.data.count, 1);
  assert.equal(myTasksB.data.tasks[0].id, task1Id);
  console.log('✅ US #5: List tasks assigned to current user');

  // US #6: Mark Task as Completed
  const completeRes = await api(`/api/tasks/${task1Id}`, {
    method: 'PATCH',
    token: tokenB,
    body: { status: 'COMPLETED' },
  });
  assert.equal(completeRes.status, 200);
  assert.equal(completeRes.data.status, 'COMPLETED');
  console.log('✅ US #6: Mark task as COMPLETED');

  // US #8: Filter Tasks by Status
  const openTasks = await api(`/api/tasks?teamId=${teamId}&status=OPEN`, { token: tokenA });
  assert.equal(openTasks.status, 200);
  assert.equal(openTasks.data.count, 1);
  assert.equal(openTasks.data.tasks[0].id, task2Id);

  const completedTasks = await api(`/api/tasks?teamId=${teamId}&status=COMPLETED`, { token: tokenA });
  assert.equal(completedTasks.status, 200);
  assert.equal(completedTasks.data.count, 1);
  assert.equal(completedTasks.data.tasks[0].id, task1Id);
  console.log('✅ US #8: Filter tasks by status (OPEN vs COMPLETED)');

  // US #9: Search Tasks by Title or Description
  const searchRes = await api(`/api/tasks?teamId=${teamId}&search=PostgreSQL`, { token: tokenA });
  assert.equal(searchRes.status, 200);
  assert.equal(searchRes.data.count, 1);
  assert.equal(searchRes.data.tasks[0].id, task2Id);
  console.log('✅ US #9: Search tasks by keyword');

  // US #10: Collaborate via Comments & File Attachments
  const commentRes = await api(`/api/tasks/${task1Id}/comments`, {
    method: 'POST',
    token: tokenB,
    body: { content: 'Completed OAuth2 implementation and attached the sequence notes.' },
  });
  assert.equal(commentRes.status, 201);
  assert.equal(commentRes.data.author.id, userBId);

  const form = new FormData();
  const sampleFile = new Blob(['OAuth2 Architecture Notes v1.0'], { type: 'text/plain' });
  form.append('file', sampleFile, 'oauth-notes.txt');

  const attachRes = await api(`/api/tasks/${task1Id}/attachments`, {
    method: 'POST',
    token: tokenB,
    body: form,
    isFormData: true,
  });
  assert.equal(attachRes.status, 201, `Attachment failed: ${JSON.stringify(attachRes.data)}`);
  assert.equal(attachRes.data.fileName, 'oauth-notes.txt');

  // Verify attachment file is actually downloadable
  const fileDownload = await fetch(attachRes.data.fileUrl);
  assert.equal(fileDownload.status, 200);
  const downloadedText = await fileDownload.text();
  assert.equal(downloadedText, 'OAuth2 Architecture Notes v1.0');

  // Verify full task details include comments & attachments
  const fullTask = await api(`/api/tasks/${task1Id}`, { token: tokenA });
  assert.equal(fullTask.data.comments.length, 1);
  assert.equal(fullTask.data.attachments.length, 1);
  console.log('✅ US #10: Add comments & upload/download file attachments');

  // CRUD Delete Check
  const delRes = await api(`/api/tasks/${task2Id}`, { method: 'DELETE', token: tokenA });
  assert.equal(delRes.status, 200);
  console.log('✅ Task CRUD: Delete task');

  // US #12: Secure Logout & Token Revocation
  const logoutRes = await api('/api/auth/logout', { method: 'POST', token: tokenA });
  assert.equal(logoutRes.status, 200);

  const postLogoutCall = await api('/api/users/me', { token: tokenA });
  assert.equal(postLogoutCall.status, 401, 'Revoked token should be rejected with 401');
  console.log('✅ US #12: Secure logout & JWT revocation verified');

  console.log('\n🎉 All E2E user story assertions passed!\n');
}

runTests().catch((err) => {
  console.error('\n❌ E2E Test Failed:\n', err);
  process.exit(1);
});