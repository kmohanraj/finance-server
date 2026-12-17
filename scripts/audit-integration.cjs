// Run with node -r ts-node/register/transpile-only scripts/audit-integration.cjs on a disposable, migrated database.
const assert = require("node:assert/strict");
const url = new URL(process.env.DATABASE_CONNECTION);
assert.equal(url.hostname, "localhost");
assert.equal(url.pathname, "/fin_audit_test");
assert.ok(url.searchParams.get("socket"));
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
require.cache[require.resolve("../src/app")] = {
  loaded: true,
  exports: { PrismaDBClient: db }
};
require.cache[require.resolve("../src/utils/logger")] = {
  loaded: true,
  exports: { error: () => {}, info: () => {} }
};
const loans = require("../src/services/loan.service");
const collections = require("../src/services/collection.service");
const customers = require("../src/services/customers.service");
const { cancellation } = require("../src/services/loan-cancellation");
const { handleEditRequests } = require("../src/services/loan-edit-requests");
const { list } = require("../src/controllers/api/v1/audit.controller");
async function query(user, query = {}) {
  const res = {
    status(n) {
      this.code = n;
      return this;
    },
    json(body) {
      return this.code || body.info;
    }
  };
  return list({ user, query }, res);
}
async function run() {
  const code = String(Date.now());
  const org = await db.organizations.create({
    data: {
      name: "Audit test",
      email: code + "@example.test",
      phone: code.slice(-10),
      address: "Test"
    }
  });
  const branch = await db.branches.create({
    data: { name: "Central", org_id: org.id }
  });
  const admin = {
    user_id: 12,
    org_id: org.id,
    role_id: 2,
    email: "admin@example.test",
    branch_id: branch.id
  };
  const manager = {
    ...admin,
    user_id: 13,
    email: "manager@example.test",
    role_id: 3
  };
  const owner = await db.customers.create({
    data: {
      name: "Example",
      mobile: "1234567890",
      address: "Test",
      org_id: org.id,
      branch_id: branch.id,
      assignee_user_id: 13
    }
  });
  const loan = await db.loans.create({
    data: {
      customer_id: owner.id,
      loan_number: "L" + code,
      principal_amount: 1000,
      interest_amount: 100,
      collection_type_id: 1,
      tenure: 10,
      start_date: new Date(),
      end_date: new Date()
    }
  });
  const id = loan.id,
    reason = "Correct input error";
  const check = async (p, expected = 200) => {
    const r = await p;
    assert.equal(r.status, expected, JSON.stringify(r));
  };
  await check(
    loans.update({ principal_amount: 1100 }, id, owner.id, admin),
    400
  );
  await check(
    loans.update({ principal_amount: 1100, reason }, id, owner.id, manager),
    403
  );
  await check(
    handleEditRequests(manager, id, { kind: "request", collectionId: 0 })
  );
  const grant = await db.loan_edit_requests.findFirstOrThrow({
    where: { loan_id: id }
  });
  await check(
    handleEditRequests(admin, id, {
      kind: "decide",
      requestId: grant.id,
      decision: "APPROVED"
    })
  );
  await check(
    loans.update({ principal_amount: 1100, reason }, id, owner.id, manager)
  );
  await check(
    loans.update({ principal_amount: 1101, reason }, id, owner.id, manager),
    403
  );
  const changed = await db.audit_logs.findFirstOrThrow({
    where: { loan_id: id, action: "Loan modified" }
  });
  assert.equal(changed.approved_by, admin.user_id);
  assert.equal(changed.before_values.principal, "1000.00");
  assert.equal(changed.after_values.principal, "1100.00");
  await check(
    collections.create({ amount: 70, payment_mode: "CASH" }, id, admin)
  );
  const paid = await db.collections.findFirstOrThrow({
    where: { loan_id: id }
  });
  await check(
    collections.update(
      { amount: 60.25, description: reason },
      id,
      paid.id,
      admin
    )
  );
  await check(cancellation(manager, id, { reason }), 409);
  await check(collections.deleteCollection(id, paid.id, admin, "  "), 400);
  await check(collections.deleteCollection(id, paid.id, manager, reason), 403);
  // An oversized actor snapshot forces MySQL to reject the audit insert after the balance update.
  await check(
    collections.deleteCollection(
      id,
      paid.id,
      { ...admin, name: "X".repeat(300) },
      reason
    ),
    500
  );
  assert.equal(
    (await db.collections.findUniqueOrThrow({ where: { id: paid.id } }))
      .deleted_at,
    null
  );
  assert.equal(
    (
      await db.loans.findUniqueOrThrow({ where: { id } })
    ).collection_amount.toString(),
    "60.25"
  );
  await check(collections.deleteCollection(id, paid.id, admin, reason));
  await check(collections.deleteCollection(id, paid.id, admin, reason), 404);
  assert.ok(
    (await db.collections.findUniqueOrThrow({ where: { id: paid.id } }))
      .deleted_at
  );
  assert.equal(
    (
      await db.loans.findUniqueOrThrow({ where: { id } })
    ).collection_amount.toString(),
    "0"
  );
  assert.equal(
    (
      await query(admin, { action: "Collection reversed" })
    ).rows[0].amount_delta.toString(),
    "-60.25"
  );
  await check(customers.remove(owner.id, admin, reason), 409);
  await check(loans.updateStatus(id, owner.id, "DEFAULTED", admin, reason));
  await check(loans.updateStatus(id, owner.id, "ACTIVE", admin, reason));
  const expense = await db.expenses.create({
    data: {
      amount: 45,
      org_id: org.id,
      branch_id: branch.id,
      expense_type_id: 2,
      expense_date: new Date()
    }
  });
  await check(
    require("../src/services/expense.service").review(
      expense.id,
      "APPROVED",
      "",
      expense.updated_at.toISOString(),
      admin
    )
  );
  assert.equal(
    (await query(admin, { action: "Expense approved" })).rows.length,
    1
  );
  const expenses = require("../src/services/expense.service");
  const expenseEdit = {
    amount: 62.5,
    branch_id: branch.id,
    expense_type_id: 3,
    note: "Receipt correction"
  };
  await check(expenses.update(expenseEdit, expense.id, manager), 409);
  await check(expenses.update(expenseEdit, expense.id, admin));
  await check(expenses.update(expenseEdit, expense.id, admin));
  const edits = await query(admin, { action: "Expense modified" });
  assert.equal(edits.rows.length, 1);
  const edit = edits.rows[0];
  assert.equal(edit.expense_id, expense.id);
  assert.equal(edit.actor_id, admin.user_id);
  assert.equal(edit.branch_id, branch.id);
  assert.equal(edit.before_values.amount, "45.00");
  assert.equal(edit.after_values.amount, "62.50");
  assert.equal(edit.before_values.category, 2);
  assert.equal(edit.after_values.category, 3);
  assert.equal(edit.amount_delta.toFixed(2), "17.50");
  await check(expenses.update({ ...expenseEdit, note: "Revised note" }, expense.id, admin));
  const notes = await query(manager, { action: "Expense modified" });
  assert.equal(notes.rows.length, 2);
  assert.equal(notes.rows[0].after_values.note, "Revised note");
  assert.equal(notes.rows[0].amount_delta.toString(), "0");
  await check(expenses.update({ ...expenseEdit, amount: 81 }, expense.id,
    { ...admin, name: "X".repeat(300) }), 500);
  const saved = await db.expenses.findUniqueOrThrow({ where: { id: expense.id } });
  assert.equal(saved.amount.toFixed(2), "62.50");
  assert.equal((await query(admin, { action: "Expense modified" })).rows.length, 2);
  assert.ok((await query(admin, { summary: "1" })).some(
    (entry) => entry.action === "Expense modified" && entry.count === 2
  ));
  await check(cancellation(manager, id, { reason }));
  const requestId = (await query(admin, { pending: "1" }))[0].approval_id;
  const approve = { reason, decision: "APPROVED", requestId };
  await check(
    cancellation({ ...admin, user_id: manager.user_id }, id, approve),
    403
  );
  await check(cancellation(admin, id, approve));
  await check(cancellation(admin, id, approve), 404);
  await check(customers.remove(owner.id, admin, reason));
  const rows = (await query(admin)).rows;
  assert.equal(rows[0].action, "Customer archived");
  assert.equal(
    (await query({ ...manager, branch_id: branch.id + 1 })).rows.length,
    0
  );
  assert.equal(
    (await query({ ...admin, org_id: org.id + 10000 })).rows.length,
    0
  );
  assert.equal(
    (await query({ ...manager, role_id: 4 })).rows.every(
      (r) => r.actor_id === manager.user_id
    ),
    true
  );
  assert.equal(await query(manager, { export: "1" }), 403);
  assert.ok((await query(admin, { summary: "1" })).length);
  await assert.rejects(
    db.audit_logs.delete({ where: { id: changed.id } }),
    /immutable/
  );
  await assert.rejects(
    db.audit_logs.update({
      where: { id: changed.id },
      data: { reason: "edit" }
    }),
    /immutable/
  );
  console.log(
    "Passed rollback, expense, status, approval, edit, reversal, cancellation, archive, isolation, summary and immutability checks."
  );
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
