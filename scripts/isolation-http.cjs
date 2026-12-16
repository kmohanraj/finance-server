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
    const other = await db.organizations.create({
      data: {
        name: "Separate",
        phone: "9" + code.slice(-9),
        email: "other" + code + "@example.test",
        address: "Test"
      }
    });
    const remote = await db.branches.create({
      data: { org_id: other.id, name: "Other branch" }
    });
    const second = await db.branches.create({
      data: { org_id: org.id, name: "Local second" }
    });
    const staff = await db.users.create({
      data: {
        role_id: 4,
        name: "Other employee",
        email: "separate" + code + "@example.test",
        password: "synthetic",
        org_id: other.id,
        branch_id: remote.id
      }
    });
    await db.expenses.create({
      data: {
        org_id: other.id,
        user_id: staff.id,
        branch_id: remote.id,
        expense_type_id: 2,
        amount: 500,
        expense_date: new Date()
      }
    });
    await db.work_days.create({
      data: {
        org_id: other.id,
        employee_id: staff.id,
        employee_name: staff.name,
        branch_id: remote.id,
        branch_name: remote.name,
        business_date: "2026-12-01",
        opening: 0,
        status: "APPROVED",
        difference: -100
      }
    });
    await db.audit_logs.create({
      data: {
        org_id: other.id,
        actor_id: staff.id,
        actor_name: staff.name,
        actor_role: 4,
        branch_id: remote.id,
        action: "Day started",
        reason: "Test",
        before_values: {},
        after_values: {}
      }
    });
    for (const role of [2, 3, 4]) {
      assert.deepEqual(await call(role, "GET", "/expenses"), []);
      assert.deepEqual((await call(role, "GET", "/audit-logs")).rows, []);
      assert.deepEqual(
        (await call(role, "GET", "/work-days?date=2026-12-01")).days,
        []
      );
      assert.deepEqual(
        (await call(role, "GET", "/work-days?recovery=details")).cases,
        []
      );
      assert.ok(
        (await call(role, "GET", "/users")).every((u) => u.org_id === org.id)
      );
    }
    const groupData = {
      name: "Group",
      total_amount: 10000,
      interest_amount: 100,
      tenure: 5,
      start_date: new Date()
    };
    const remoteGroup = await db.groups.create({
      data: { ...groupData, org_id: other.id, branch_id: remote.id }
    });
    const data = {
      name: "Borrower",
      mobile: "1234567890",
      address: "Test",
      branch_id: branch.id,
      assignee_user_id: users[4].id
    };
    const foreign = await db.customers.create({
      data: {
        ...data,
        org_id: other.id,
        branch_id: remote.id,
        assignee_user_id: staff.id
      }
    });
    const loan = await db.loans.create({
      data: {
        customer_id: foreign.id,
        loan_number: "other" + code,
        principal_amount: 500,
        interest_amount: 10,
        tenure: 10,
        collection_type_id: 1,
        start_date: new Date(),
        end_date: new Date()
      }
    });
    for (const role of [2, 3]) {
      assert.deepEqual(
        (await call(role, "GET", "/organizations")).map((o) => o.id),
        [org.id]
      );
      assert.ok(
        (await call(role, "GET", "/branches")).every((b) => b.org_id === org.id)
      );
      await call(role, "GET", "/branches/" + remote.id, undefined, 404);
      await call(
        role,
        "POST",
        "/customers",
        { data: { ...data, branch_id: remote.id } },
        400
      );
      await call(
        role,
        "POST",
        "/customers",
        { data: { ...data, assignee_user_id: staff.id } },
        400
      );
      await call(
        role,
        "POST",
        "/customers",
        { data: { ...data, group_id: remoteGroup.id, collection_type_id: 1 } },
        400
      );
      await call(
        role,
        "PUT",
        "/customers/" + foreign.id,
        { data: { name: "Denied" } },
        404
      );
    }
    assert.ok(
      (await call(1, "GET", "/organizations")).some((o) => o.id === other.id)
    );
    await call(2, "GET", "/organizations/" + other.id, undefined, 404);
    await call(
      2,
      "PUT",
      "/branches/" + remote.id,
      { data: { name: "Denied" } },
      404
    );
    await call(2, "PUT", "/branches/" + branch.id, {
      data: { name: "Local", org_id: other.id }
    });
    assert.equal(
      (await db.branches.findUniqueOrThrow({ where: { id: branch.id } }))
        .org_id,
      org.id
    );
    assert.equal(
      (await db.branches.findUniqueOrThrow({ where: { id: remote.id } })).name,
      "Other branch"
    );
    await call(
      2,
      "POST",
      "/groups",
      { data: { ...groupData, branch_id: remote.id } },
      400
    );
    await call(
      3,
      "POST",
      "/groups",
      { data: { ...groupData, branch_id: second.id } },
      403
    );
    await call(3, "POST", "/groups", {
      data: { ...groupData, branch_id: branch.id }
    });
    await call(3, "POST", "/customers", { data });
    const localCustomer = await db.customers.findFirstOrThrow({
      where: { org_id: org.id }
    });
    await call(
      2,
      "PUT",
      "/customers/" + localCustomer.id,
      { data: { branch_id: second.id } },
      400
    );
    await call(3, "PUT", "/customers/" + localCustomer.id, {
      data: { name: "Updated" }
    });
    for (const role of [2, 3, 4]) {
      await call(role, "GET", "/customers/" + foreign.id, undefined, 404);
      assert.equal(
        (await call(role, "GET", "/customers/" + localCustomer.id)).name,
        "Updated"
      );
      await call(
        role,
        "POST",
        "/loans/" + loan.id + "/collections",
        { data: { amount: 10, payment_mode: "CASH" } },
        404
      );
      assert.equal((await call(role, "GET", "/reports/loans")).length, 0);
      assert.equal(
        Number((await call(role, "GET", "/dashboard")).totalAmount),
        0
      );
      assert.equal(
        (await call(role, "GET", "/work-days?recovery=details")).cases.length,
        0
      );
    }
    assert.equal(
      await db.collections.count({ where: { loan_id: loan.id } }),
      0
    );
    assert.equal(
      (await db.customers.findUniqueOrThrow({ where: { id: foreign.id } }))
        .name,
      "Borrower"
    );
    await db.users.update({
      where: { id: users[4].id },
      data: { branch_id: second.id }
    });
    await call(4, "GET", "/customers/" + localCustomer.id, undefined, 404);
    await db.users.update({
      where: { id: users[3].id },
      data: { branch_id: null }
    });
    await call(3, "GET", "/users", undefined, 403);
    await db.users.update({
      where: { id: users[3].id },
      data: { branch_id: remote.id }
    });
    await call(3, "GET", "/branches", undefined, 403);
    console.log(
      "Passed organization, branch, assignment, directory, customer, loan, payment and report isolation checks."
    );
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    server.close();
    await db.$disconnect();
  }
});
