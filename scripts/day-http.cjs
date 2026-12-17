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
    for (const role_id of [2, 3, 4]) {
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
    const read = (role = 4) => call(role, "GET", "/work-days");
    const post = (role, action, body = {}, expected) =>
      call(role, "POST", "/work-days", { ...body, action }, expected);
    const pay = (expected, mode = "CASH") =>
      call(
        4,
        "POST",
        l + "/collections",
        {
          data: {
            amount: 100,
            payment_mode: mode,
            payment_reference: "123456789012"
          }
        },
        expected
      );
    assert.equal((await read()).enabled, false);
    await post(3, "configure", { enabled: true }, 403);
    await post(2, "configure", { enabled: true });
    assert.equal((await read(3)).days.length, 0);
    await post(4, "start", { opening: 10000 }, 400);
    await post(4, "start", {});
    await post(4, "start", {}, 409);
    const previous = (await read()).days[0];
    assert.equal(previous.summary.expected, "0.00");
    assert.equal(Number(previous.opening), 0);
    await db.work_days.update({
      where: { id: previous.id },
      data: { business_date: "2020-01-01", open_employee: users[4].id }
    });
    await pay(200, "UPI");
    assert.equal((await read()).days.length, 2);
    assert.equal(Number((await read()).days[0].opening), 0);
    const other = await db.branches.create({
      data: { org_id: org.id, name: "Other" }
    });
    await db.users.update({
      where: { id: users[3].id },
      data: { branch_id: other.id }
    });
    assert.equal((await read(3)).days.length, 0);
    await db.users.update({
      where: { id: users[3].id },
      data: { branch_id: branch.id }
    });
    const stale = (await read()).days[0];
    await pay();

    await pay(200, "BANK");
    const expense = await db.expenses.create({
      data: {
        user_id: users[4].id,
        branch_id: branch.id,
        org_id: org.id,
        expense_date: new Date(),
        expense_type_id: 2,
        status: "APPROVED",
        amount: 10
      }
    });
    const d = (await read()).days[0];
    assert.equal(d.eligible.length, 1);
    assert.equal((await read()).days[1].eligible.length, 0);
    assert.equal((await read(3)).days[0].eligible.length, 0);
    assert.equal(d.summary.customers, 1);
    assert.equal(d.summary.bank, "100.00");
    assert.equal(d.summary.upi, "100.00");
    await post(4, "submit", { ...stale, submitted: 120 }, 409);
    await post(4, "submit", { ...d, submitted: 120, expenseIds: [-1] }, 409);
    const end = {
      ...d,
      spent: "10.00",
      expenseIds: [expense.id],
      submitted: 89
    };
    await post(4, "submit", { ...end, spent: "9.00" }, 409);
    await post(4, "submit", end, 400);
    await post(4, "submit", { ...end, reason: "Short by one" });
    await pay(409);
    const p = await db.collections.findFirstOrThrow({
      where: { work_day_id: d.id, payment_mode: "CASH" }
    });
    const reverse = l + "/collections/" + p.id + "/reverse";
    await call(2, "POST", reverse, { reason: "test" }, 409);
    const review = (await read(3)).days[0];
    assert.equal(review.summary.expected, "90.00");
    assert.equal(Number(review.difference), -1);
    await post(2, "configure", { enabled: false }, 409);
    await post(4, "approve", { ...review, received: 89 }, 403);
    await post(3, "approve", { ...review, received: 90 }, 400);
    await post(3, "return", { ...review, reason: "Check cash" });
    await post(4, "submit", {
      ...(await read()).days[0],
      spent: "10.00",
      expenseIds: [expense.id],
      submitted: 90
    });
    await post(3, "approve", { ...(await read(3)).days[0], received: 90 });
    const approved = (await read(2)).days[0];
    await post(3, "reopen", { ...approved, reason: "test" }, 403);
    await post(2, "reopen", approved, 400);
    await post(2, "reopen", { ...approved, reason: "Correction" });
    await call(2, "POST", reverse, { reason: "duplicate" });
    assert.equal((await read()).days[0].summary.cash, "0.00");
    assert.equal(
      (await call(2, "GET", "/audit-logs?action=Day%20reopened")).rows.length,
      1
    );
    const report = async (role = 4) =>
      await call(role, "GET", "/work-days?recovery=details");
    const current = async () => (await report()).cases[0];
    await post(4, "submit", { ...(await read()).days[1], submitted: 0 });
    await pay();
    await post(4, "submit", {
      ...(await read()).days[0],
      submitted: 50,
      reason: "Count short"
    });
    await post(3, "approve", { ...(await read(3)).days[0], received: 50 });
    const beforeRecovery = (await call(2, "GET", "/dashboard?portfolio=1"))
      .totalCollection;
    const initial = await current();
    assert.equal(Number(initial.outstanding), 50);
    await post(4, "repay", { ...initial, amount: "10" }, 403);
    await post(3, "assign", initial, 400);
    await post(3, "assign", { ...initial, reason: "Handover verified" });
    await post(4, "repay", { ...initial, amount: "10" }, 409);
    await post(4, "repay", { ...(await current()), amount: "51" }, 400);
    await post(4, "repay", { ...(await current()), amount: "20.25" });
    assert.equal(Number((await current()).outstanding), 50);
    await post(
      4,
      "confirmReceipt",
      { ...(await current()), received: "20.25" },
      403
    );
    await post(
      3,
      "confirmReceipt",
      { ...(await current()), received: "20" },
      400
    );
    await post(3, "rejectReceipt", {
      ...(await current()),
      reason: "Not received"
    });
    await post(4, "repay", { ...(await current()), amount: "20.25" });
    await post(3, "confirmReceipt", {
      ...(await current()),
      received: "20.25"
    });
    assert.equal(Number((await current()).outstanding), 29.75);
    await post(2, "reopen", { ...(await current()), reason: "test" }, 409);
    await post(
      3,
      "writeOff",
      { ...(await current()), amount: "29.75", reason: "Loss" },
      403
    );
    await post(2, "writeOff", { ...(await current()), amount: "29.75" }, 400);
    await post(2, "writeOff", {
      ...(await current()),
      amount: "29.75",
      reason: "Loss"
    });
    const totals = (await report(2)).totals;
    assert.equal(Number(totals.outstanding), 0);
    assert.equal(Number(totals.recovered), 20.25);
    assert.equal(Number(totals.writtenOff), 29.75);
    await db.users.update({
      where: { id: users[3].id },
      data: { branch_id: other.id }
    });
    assert.equal((await report(3)).cases.length, 0);
    assert.equal(
      (await call(2, "GET", "/audit-logs?action=Repayment%20confirmed")).rows
        .length,
      1
    );
    assert.equal((await read(2)).days[0].recoveryStarted, true);
    assert.equal(
      (await call(2, "GET", "/dashboard?portfolio=1")).totalCollection,
      beforeRecovery
    );
    assert.equal(
      Number(
        (await call(4, "GET", "/work-days?recovery=summary")).totals.assigned
      ),
      0
    );
    console.log(
      "Daily settlement, recoveries and unchanged collection totals passed"
    );
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    server.close();
    await db.$disconnect();
  }
});
