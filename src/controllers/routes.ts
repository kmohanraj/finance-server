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
import * as LoanController from "./api/v1/loans.controller";
import Authorization from "../middleware/Authorization/authorization";
import verifyToken from "../middleware/Authorization/verifyToken";
import { UserValidator } from "../validator";
import CONSTANTS from "../config/constants";

const { SUPER_ADMIN, ADMIN, MANAGER, EMPLOYEE } = CONSTANTS.ROLES;

const router = express.Router();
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
router.post("/auth/login", UserValidator.loginValidator, UserController.login);
router.post(
  "/auth/logout",
  verifyToken,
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
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id, ADMIN.id, MANAGER.id, EMPLOYEE.id),
  UserController.resetPasswordAtFirst
);
router.delete(
  "/:userId/user/delete",
  verifyToken,
  UserController.remove,
  Authorization.hasRole(SUPER_ADMIN.id, ADMIN.id, MANAGER.id)
);
router.put(
  "/:userId/user/update/:id",
  verifyToken,
  Authorization.hasRole(SUPER_ADMIN.id, ADMIN.id, MANAGER.id),
  UserValidator.updateValidator,
  UserController.update
);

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
  "/customers/:customerId",
  verifyToken,
  CustomerController.findByValue
);
router.put("/customers/:customerId", verifyToken, CustomerController.update);
router.patch("/customers/:customerId", verifyToken, BranchController.update);
router.delete(
  "/customers/:customerId",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id),
  CustomerController.remove
);
// -------------------------------------Loans------------------------------------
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
  Authorization.hasRole(ADMIN.id, MANAGER.id),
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
  Authorization.hasRole(ADMIN.id, MANAGER.id),
  LoanController.updateStatus
);
// router.delete(
//   "/customers/:customerId/loans/:loanId",
//   verifyAuth,
//   LoanController.remove
// );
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
router.delete(
  "/loans/:loanId/collections/:collectionId",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id),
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
router.delete(
  "/expenses/:expenseId",
  verifyToken,
  Authorization.hasRole(ADMIN.id, MANAGER.id, EMPLOYEE.id),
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
