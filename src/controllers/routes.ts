import * as Settings from "./api/v1/settings.controller";
import { PrismaDBClient } from "../app";
import { measureTraffic, systemSnapshot } from "../services/system-health";
import * as Notices from "./api/v1/notifications.controller";
import { collectionReport } from "./api/v1/collection-report.controller";
import { backups } from "./api/v1/backups.controller";
import { days } from "./api/v1/work-days.controller";
import * as Audit from "./api/v1/audit.controller";
import express from "express";
import UserController from "./api/v1/users.controller";
import * as BranchController from "../controllers/api/v1/branch.controller";
import * as CollectionController from "../controllers/api/v1/collections.controller";
import * as CustomerController from "../controllers/api/v1/customers.controller";
import * as GroupController from "../controllers/api/v1/groups.controller";
import * as GroupMembersController from "../controllers/api/v1/group_members.controller";
import * as GroupCollectionController from "../controllers/api/v1/group_collections.controller";
import * as DashboardController from "./api/v1/dashboard.controller";
import * as ExpenseController from "./api/v1/expense.controller";
import * as OrganizationController from "../controllers/api/v1/organization.controller";
import * as SubscriptionController from "./api/v1/subscription.controller";
import * as LoanController from "./api/v1/loans.controller";
import Authorization from "../middleware/Authorization/authorization";
import verifyToken, { verifyPasswordSetupToken } from "../middleware/Authorization/verifyToken";
import { UserValidator } from "../validator";
import CONSTANTS from "../config/constants";

const { SUPER_ADMIN, ADMIN, MANAGER, EMPLOYEE } = CONSTANTS.ROLES;

const router = express.Router();
router.use(measureTraffic);
router.get("/branding", Settings.branding);
router.get("/settings", verifyToken, Authorization.hasRole(SUPER_ADMIN.id), Settings.settings);
router.put("/settings", verifyToken, Authorization.hasRole(SUPER_ADMIN.id), Settings.settings);
router.get("/system-health", verifyToken, Authorization.hasRole(SUPER_ADMIN.id), async (_req, res, next) => {
  try {
    const info = await systemSnapshot(() => PrismaDBClient.$queryRaw`SELECT 1`);
    res.json({ info });
  } catch (error) {
    next(error);
  }
});

router.use((req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const site = req.get("Sec-Fetch-Site");
  if (req.get("X-Finserv-Request") !== "1" || (site && site !== "same-origin")) {
    return res.status(403).json({ info: "Request origin could not be verified." });
  }
  return next();
});
// const verifyAuth = [
//   Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
//   verifyToken
// ];

// -------------------------------------Users------------------------------

router.post(
  "/users/register",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id, ADMIN.id, MANAGER.id),
  UserValidator.registerValidator,
  UserController.register
);
router.post("/auth/mobile/unlock", verifyToken, UserController.unlock);
router.get("/auth/session", verifyPasswordSetupToken, UserController.session);
router.post("/auth/login", UserValidator.loginValidator, UserController.login);
router.post("/auth/mobile/login", UserValidator.loginValidator, UserController.mobileLogin);
router.post(
  "/auth/logout",
  verifyPasswordSetupToken,
  Authorization.hasRole(SUPER_ADMIN.id, ADMIN.id, MANAGER.id, EMPLOYEE.id),
  UserController.logout
);
router.get(
  "/users",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id, ADMIN.id, MANAGER.id, EMPLOYEE.id),
  UserController.getAll
);
router.post(
  "/user/reset-password-first-login",
  verifyPasswordSetupToken,
  Authorization.hasRole(SUPER_ADMIN.id, ADMIN.id, MANAGER.id, EMPLOYEE.id),
  UserController.resetPasswordAtFirst
);
router.delete(
  ["/users/:id", "/:userId/user/delete"],
  verifyToken,
  Authorization.hasRole(ADMIN.id),
  UserController.remove
);
router.put(
  ["/users/:id", "/:userId/user/update/:id"],
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id, ADMIN.id, MANAGER.id),
  UserValidator.updateValidator,
  UserController.update
);

router.post(
  "/users/:id/reset-password",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id),
  UserController.resetOrganizationAdminPassword
);
router.get("/notifications", verifyToken, Authorization.hasRole(SUPER_ADMIN.id, ADMIN.id, MANAGER.id, EMPLOYEE.id), Notices.list);
router.post("/notifications", verifyToken, Authorization.hasRole(SUPER_ADMIN.id, ADMIN.id), Notices.publish);
router.delete("/notifications/:id", verifyToken, Authorization.hasRole(SUPER_ADMIN.id, ADMIN.id), Notices.withdraw);
router.get("/backups", verifyToken, Authorization.hasRole(SUPER_ADMIN.id), backups);
router.get("/work-days", verifyToken, Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id), days);
router.post("/work-days", verifyToken, Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id), days);
router.get("/audit-logs", verifyToken, Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id), Audit.list);
router.post("/loans/:loanId/cancellation", verifyToken, Authorization.hasRole(ADMIN.id, MANAGER.id), Audit.review);
router.get("/user/profile", verifyToken, UserController.getOwnProfile);
router.put("/user/profile", verifyToken, UserController.updateOwnProfile);
router.post("/user/change-password", verifyToken, UserController.changePassword);

// -------------------------------------Dashboard------------------------------

router.get(
  "/dashboard",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id, ADMIN.id, MANAGER.id, EMPLOYEE.id),
  DashboardController.getAll
);

// -------------------------------------Organizations--------------------------------
router.post(
  "/organizations",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id),
  OrganizationController.create
);
router.get(
  "/organizations",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id, ADMIN.id, MANAGER.id),
  OrganizationController.getAll
);
router.get("/subscription-payments", verifyToken, Authorization.hasRole(SUPER_ADMIN.id), OrganizationController.ledger);
router.post("/subscription-payments/:id/refunds", verifyToken, Authorization.hasRole(SUPER_ADMIN.id), OrganizationController.refund);
router.get(
  "/organizations/:orgId/payments",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id),
  OrganizationController.listPayments
);
router.post(
  "/organizations/:orgId/renewals",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id),
  OrganizationController.renewSubscription
);
router.get(
  "/organizations/:orgId",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id, ADMIN.id),
  OrganizationController.getAll
);
router.put(
  "/organizations/:orgId",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id),
  OrganizationController.update
);
router.patch(
  "/organizations/:orgId",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id),
  OrganizationController.update
);
router.delete(
  "/organizations/:orgId",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id),
  OrganizationController.remove
);
router.delete(
  "/organizations/:orgId/hard-delete",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id),
  OrganizationController.hardDelete
);
// -------------------------------------Subscription Plans--------------------------------
router.get(
  "/subscription-plans",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id),
  SubscriptionController.getAll
);
router.get(
  "/subscription-plans/:id",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id),
  SubscriptionController.getById
);
router.post(
  "/subscription-plans",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id),
  SubscriptionController.create
);
router.put(
  "/subscription-plans/:id",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id),
  SubscriptionController.update
);
router.delete(
  "/subscription-plans/:id",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id),
  SubscriptionController.remove
);
// -------------------------------------Branches--------------------------------
router.post(
  "/branches",
  verifyToken,
  Authorization.hasRole(ADMIN.id),
  BranchController.create
);
router.get(
  "/branches",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
  BranchController.getAll
);
router.get("/branches/:branchId", verifyToken, BranchController.getAll);
router.put(
  "/branches/:branchId",
  verifyToken,
  Authorization.hasRole(ADMIN.id),
  BranchController.update
);
// router.patch("/branches/:branchId", verifyAuth, BranchController.update);
router.delete(
  "/branches/:branchId",
  verifyToken,
  Authorization.hasRole(ADMIN.id),
  BranchController.remove
);
// -------------------------------------Customers--------------------------------
router.post(
  "/customers",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id),
  CustomerController.create
);
router.get(
  "/customers",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
  CustomerController.getAll
);
router.get(
  "/customers/search",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
  CustomerController.search
);
router.get(
  "/customers/:customerId",
  verifyToken,
  CustomerController.findByValue
);
router.put("/customers/:customerId", verifyToken, Authorization.hasRole(ADMIN.id, MANAGER.id), CustomerController.update);
router.patch("/customers/:customerId", verifyToken, Authorization.hasRole(ADMIN.id, MANAGER.id), CustomerController.update);
router.delete(
  "/customers/:customerId",
  verifyToken,
  Authorization.hasRole(ADMIN.id),
  CustomerController.remove
);
// -------------------------------------Loans------------------------------------
router.get(
  "/reports/collections",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
  collectionReport
);
router.get(
  "/reports/loans",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
  LoanController.listForReport
);
router.post(
  "/customers/:customerId/loans",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id),
  LoanController.create
);
router.get(
  "/customers/:customerId/loans",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
  LoanController.getAll
);
router.get(
  "/customers/:customerId/loans/:loanId",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
  LoanController.findByValue
);

router.put(
  "/customers/:customerId/loans/:loanId",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
  LoanController.update
);
// router.patch(
//   "/customers/:customerId/loans/:loanId",
//   verifyAuth,
//   LoanController.update
// );
// router.get("/customers/:customerId/loans", verifyAuth, LoanController.getAll);
// router.get(
//   "/customers/:customerId/loans/:loanId",
//   verifyAuth,
//   LoanController.getAll
// );
router.post(
  "/customers/:customerId/loans/:loanId/status",
  verifyToken,
  Authorization.hasRole(ADMIN.id),
  LoanController.updateStatus
);
// router.delete(
//   "/customers/:customerId/loans/:loanId",
//   verifyAuth,
//   LoanController.remove
// );
router.get(
  "/loans/edit-requests/pending",
  verifyToken,
  Authorization.hasRole(ADMIN.id),
  LoanController.listPendingRequests
);
router.get(
  "/loans/:loanId/edit-requests",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
  LoanController.listEditRequests
);
router.post(
  "/loans/:loanId/edit-requests",
  verifyToken,
  Authorization.hasRole(MANAGER.id, EMPLOYEE.id),
  LoanController.requestEdit
);
router.patch(
  "/loans/:loanId/edit-requests/:requestId",
  verifyToken,
  Authorization.hasRole(ADMIN.id),
  LoanController.decideEditRequest
);
// -------------------------------------Collections------------------------------
router.post(
  "/loans/:loanId/collections",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
  CollectionController.create
);
router.get(
  "/customers/:customerId/loans/:loanId/collections",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
  CollectionController.getAll
);
router.get(
  "/customers/:customerId/loans/:loanId/collections/:collectionId",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
  CollectionController.getAll
);
router.put(
  "/loans/:loanId/collections/:collectionId",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
  CollectionController.update
);
router.patch(
  "/customers/:customerId/loans/:loanId/collections/:collectionId",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
  CollectionController.update
);
router.post(
  "/loans/:loanId/collections/:collectionId/reverse",
  verifyToken,
  Authorization.hasRole(ADMIN.id),
  CollectionController.deleteCollection
);
// Older clients must also supply a reason. Both routes perform a reversal.
router.delete(
  "/loans/:loanId/collections/:collectionId",
  verifyToken,
  Authorization.hasRole(ADMIN.id),
  CollectionController.deleteCollection
);

// Dashboard
// router.get("/:userId/dashboard", DashboardController.getAll);

// -------------------------------------Expenses------------------------------
router.post(
  "/expenses",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
  ExpenseController.create
);
router.put(
  "/expenses/:expenseId",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
  ExpenseController.update
);
router.patch(
  "/expenses/:expenseId/review",
  verifyToken,
  Authorization.hasRole(ADMIN.id),
  ExpenseController.review
);
router.delete(
  "/expenses/:expenseId",
  verifyToken,
  Authorization.hasRole(ADMIN.id),
  ExpenseController.remove
);
router.get(
  "/expenses",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
  ExpenseController.getAll
);
// -------------------------------------Groups--------------------------------
router.post(
  "/groups",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id),
  GroupController.create
);
router.get(
  "/groups",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id),
  GroupController.getAll
);
// -------------------------------------Group Member--------------------------------
router.get(
  "/group-members/:groupId",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id),
  GroupMembersController.getById
);
// -------------------------------------Group Collection--------------------------------
router.post(
  "/group/:groupId/member/:memberId/group_collection",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id),
  GroupCollectionController.create
);

router.get(
  "/group/:groupId/member/:memberId/collections",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
  GroupCollectionController.getAll
);

export default router;
