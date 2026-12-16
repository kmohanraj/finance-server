const { createRequire } = require("node:module");
const local = createRequire(process.cwd() + "/index.js");
const assert = require("node:assert/strict");
const url = new URL(process.env.DATABASE_CONNECTION);
assert.equal(url.hostname, "localhost");
assert.equal(url.pathname, "/fin_audit_test");
assert.ok(url.searchParams.get("socket"));
const { default: app, PrismaDBClient: db } = local("./src/app");
const { createBrowserSession, hashSession } = local(
  "./src/utils/browser-session"
);
const server = app.listen(0, "127.0.0.1", async () => {
  try {
    const base = "http://127.0.0.1:" + server.address().port + "/api/v1";
    const code = String(Date.now());
    const org = await db.organizations.create({
      data: {
        name: "Test",
        phone: code.slice(-10),
        email: code + "@example.test",
        address: "Test"
      }
    });
    const branch = await db.branches.create({
      data: { name: "Test branch", org_id: org.id }
    });
    const users = [];
    for (const role_id of [1, 2, 3, 4]) {
      await db.roles.upsert({
        where: { id: role_id },
        update: {},
        create: { id: role_id, name: "Test" + role_id }
      });
      const user = await db.users.create({
        data: {
          name: "Test " + role_id,
          email: role_id + code + "@example.test",
          password: "synthetic",
          role_id,
          isFirstLogin: false,
          org_id: org.id,
          branch_id: branch.id
        }
      });
      const token = createBrowserSession(user.id, Date.now() + 60000);
      await db.users.update({
        where: { id: user.id },
        data: { access_token: hashSession(token) }
      });
      users[role_id] = { ...user, token };
    }
    async function call(role, method, path, body, expected = 200) {
      const r = await fetch(base + path, {
        method,
        headers: {
          "X-Finserv-Client": "native",
          "X-Finserv-Request": "1",
          Authorization: "Bearer " + users[role]?.token,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
      });
      const text = await r.text();
      assert.equal(r.status, expected, path + " " + text.slice(0, 100));
      return text.startsWith("{") ? JSON.parse(text).info : null;
    }
    await call(0, "GET", "/backups", undefined, 401);
    for (const role of [2, 3, 4])
      await call(role, "GET", "/backups", undefined, 403);
    process.env.BACKUP_ENABLED = "false";
    delete process.env.BACKUP_STATE_DIR;
    assert.equal((await call(1, "GET", "/backups")).status, "Disabled");
    const customer = await db.customers.create({
      data: {
        name: "Test borrower",
        mobile: "1234567890",
        address: "Test",
        assignee_user_id: users[4].id,
        org_id: org.id,
        branch_id: branch.id
      }
    });
    const loan = await db.loans.create({
      data: {
        customer_id: customer.id,
        loan_number: "LN" + code,
        principal_amount: 1000,
        interest_amount: 100,
        collection_type_id: 1,
        tenure: 10,
        start_date: new Date(),
        end_date: new Date()
      }
    });
    const l = "/loans/" + loan.id;
    await call(0, "GET", "/audit-logs", undefined, 401);
    await call(2, "POST", l + "/collections", {
      data: { amount: 100, payment_mode: "CASH" }
    });
    const payment = await db.collections.findFirstOrThrow({
      where: { loan_id: loan.id }
    });
    const reverse = l + "/collections/" + payment.id + "/reverse";
    await call(4, "POST", reverse, { reason: "test" }, 403);
    await call(2, "POST", reverse, {}, 400);
    await call(2, "POST", reverse, { reason: "test" });
    assert.equal(
      (await call(2, "GET", "/dashboard?portfolio=1")).totalCollection,
      0
    );
    assert.equal(
      (await call(2, "GET", "/audit-logs?search=borrower&branch=Test")).rows
        .length,
      1
    );
    assert.equal((await call(4, "GET", "/audit-logs")).rows.length, 0);
    await call(3, "GET", "/audit-logs?export=1", undefined, 403);
    await call(3, "POST", l + "/cancellation", { reason: "Duplicate" });
    const request = (await call(2, "GET", "/audit-logs?pending=1"))[0];
    await call(2, "POST", l + "/cancellation", {
      reason: "Confirmed",
      requestId: request.approval_id,
      decision: "APPROVED"
    });
    assert.equal(
      (await call(2, "GET", "/dashboard?portfolio=1")).totalAmount,
      0
    );
    await call(2, "DELETE", "/customers/" + customer.id, {
      reason: "Duplicate"
    });
    assert.equal((await call(2, "GET", "/audit-logs?export=1")).rows.length, 4);
    console.log(
      "HTTP auth, reversal, cancellation, dashboard, archive and export scope passed"
    );
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    server.close();
    await db.$disconnect();
  }
});
